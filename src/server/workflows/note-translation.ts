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
import { noteContentSchema } from "../../shared/notes";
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
          const result = await translateNote(
            env,
            noteContentSchema.parse(JSON.parse(job.source_json)),
            job.source_language,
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
