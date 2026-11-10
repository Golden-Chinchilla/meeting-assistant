import { transcriptSchema } from "../../shared/processing";
import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import type { Env } from "../env";
import {
  readJob,
  readNote,
  failTranslation,
  publishTranslation,
} from "../services/note-store";
import { translateNote } from "../services/note-translation";
import { noteContentSchema, pairedContentSchema } from "../../shared/notes";
export class NoteTranslationWorkflow extends WorkflowEntrypoint<
  Env,
  { jobId: string }
> {
  async run(event: WorkflowEvent<{ jobId: string }>, step: WorkflowStep) {
    const env = this.env;
    const id = event.payload.jobId;
    if (id !== event.instanceId) throw new Error("INVALID_JOB");
    const job = await readJob(env.DB, id);
    if (!job) throw new Error("JOB_MISSING");
    try {
      const output = await step.do(
        "translate-item",
        { retries: { limit: 0, delay: "10 seconds" }, timeout: "2 minutes" },
        async () => {
          const item = await readNote(env.DB, job.meeting_id, job.item_id);
          if (
            !item ||
            item.version !== job.version ||
            item.active_job_id !== id ||
            item.sync_status !== "pending"
          ) {
            await env.DB.prepare(
              "UPDATE note_sync_jobs SET status = 'superseded', completed_at = ? WHERE id = ?",
            )
              .bind(new Date().toISOString(), id)
              .run();
            return null;
          }
          await env.DB.prepare(
            "UPDATE note_sync_jobs SET status = 'running' WHERE id = ?",
          )
            .bind(id)
            .run();
          const original = await env.DB.prepare(
            "SELECT content_json FROM note_revisions WHERE meeting_id = ? AND item_id = ? AND event = 'generated' LIMIT 1",
          )
            .bind(job.meeting_id, job.item_id)
            .first<{ content_json: string }>();
          const reference = original
            ? pairedContentSchema.parse(JSON.parse(original.content_json))
            : null;
          let citedContext = "";
          const ids: number[] = JSON.parse(item.evidence_json);
          if (ids.length) {
            const recording = await env.DB.prepare(
              "SELECT transcript_key FROM meeting_processing WHERE meeting_id = ?",
            )
              .bind(job.meeting_id)
              .first<{ transcript_key: string | null }>();
            const object = recording?.transcript_key
              ? await env.RECORDINGS.get(recording.transcript_key)
              : null;
            if (object) {
              const transcript = transcriptSchema.parse(await object.json());
              const selected = new Set(ids);
              citedContext = transcript.segments
                .filter((segment) => selected.has(segment.id))
                .map((segment) => `Speaker ${segment.speaker}: ${segment.text}`)
                .join("\n")
                .slice(0, 12000);
            }
          }
          const target = job.source_language === "zh" ? "en" : "zh";
          const bounded = (content: {
            text: string;
            owner: string | null;
            deadline: string | null;
          }) => ({ ...content, text: content.text.slice(0, 6000) });
          const result = await translateNote(
            env,
            noteContentSchema.parse(JSON.parse(job.source_json)),
            job.source_language,
            reference
              ? {
                  source: bounded(reference[job.source_language]),
                  target: bounded(reference[target]),
                  citedContext,
                }
              : undefined,
          );
          // Persist provider result before publication. Workflow replay of the next step never calls the provider again.
          await env.DB.prepare(
            "UPDATE note_sync_jobs SET result_json = ?, usage_json = ? WHERE id = ?",
          )
            .bind(
              JSON.stringify(result.content),
              JSON.stringify(result.usage),
              id,
            )
            .run();
          return {
            content: result.content,
            usageJson: JSON.stringify(result.usage),
          };
        },
      );
      if (output)
        await step.do("publish-if-current", async () =>
          publishTranslation(
            env.DB,
            job,
            output.content,
            JSON.parse(output.usageJson),
          ),
        );
    } catch (error) {
      const code =
        error instanceof Error &&
        ["CONFIG", "LOCAL_AI_DISABLED", "INVALID_TRANSLATION"].includes(
          error.message,
        )
          ? error.message
          : "TRANSLATION_FAILED";
      await step.do("preserve-edit-on-failure", async () =>
        failTranslation(env.DB, job, code),
      );
      throw new Error(code);
    }
  }
}
