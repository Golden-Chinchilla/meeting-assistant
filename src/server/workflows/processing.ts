import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import type { Env } from "../env";
import { assembly, normalize, uploadLocalAudio } from "../services/assembly";
import { presignAudio } from "../services/storage";
import { generateNotes, reviewNotes } from "../services/notes";
import { applyApprovals } from "../services/note-audit";
import { transcriptSchema, notesSchema } from "../../shared/processing";
export interface ProcessingRow {
  meeting_id: string;
  workflow_id: string;
  provider_job_id: string | null;
  submission_started: number;
  transcript_key: string | null;
  notes_key: string | null;
  error_code: string | null;
  started_at: string;
  completed_at: string | null;
  expected_speakers: number | null;
}
export class MeetingProcessingWorkflow extends WorkflowEntrypoint<
  Env,
  { meetingId: string }
> {
  async run(event: WorkflowEvent<{ meetingId: string }>, step: WorkflowStep) {
    const id = event.payload.meetingId;
    const env = this.env;
    const read = () =>
      env.DB.prepare("SELECT * FROM meeting_processing WHERE meeting_id = ?")
        .bind(id)
        .first<ProcessingRow>();
    try {
      // A completed durable upload step is reused if the following submit step is resumed.
      const uploadedAudioUrl =
        env.APP_ENV === "production"
          ? null
          : await step.do(
              "upload-local-acceptance-audio",
              {
                retries: { limit: 0, delay: "10 seconds" },
                timeout: "2 minutes",
              },
              async () => {
                const row = await read();
                if (!row || row.workflow_id !== event.instanceId)
                  throw new Error("STALE_RUN");
                if (
                  row.provider_job_id ||
                  row.transcript_key ||
                  row.submission_started
                )
                  return null;
                const meeting = await env.DB.prepare(
                  "SELECT audio_key FROM meetings WHERE id = ?",
                )
                  .bind(id)
                  .first<{ audio_key: string | null }>();
                const object = meeting?.audio_key
                  ? await env.RECORDINGS.get(meeting.audio_key)
                  : null;
                if (!object) throw new Error("AUDIO_MISSING");
                return uploadLocalAudio(env, object.body, object.size);
              },
            );
      const job = await step.do(
        "submit-transcription",
        { retries: { limit: 0, delay: "10 seconds" }, timeout: "90 seconds" },
        async () => {
          const row = await read();
          if (!row || row.workflow_id !== event.instanceId)
            throw new Error("STALE_RUN");
          if (row.transcript_key) return null;
          if (row.provider_job_id) return row.provider_job_id;
          // A POST can succeed before the response is lost. Never blindly submit it twice.
          if (row.submission_started) throw new Error("SUBMISSION_UNCERTAIN");
          const meeting = await env.DB.prepare(
            "SELECT audio_key FROM meetings WHERE id = ?",
          )
            .bind(id)
            .first<{ audio_key: string }>();
          if (!meeting?.audio_key) throw new Error("AUDIO_MISSING");
          const url =
            uploadedAudioUrl ?? (await presignAudio(env, meeting.audio_key));
          await env.DB.prepare(
            "UPDATE meeting_processing SET submission_started = 1 WHERE meeting_id = ?",
          )
            .bind(id)
            .run();
          let result;
          try {
            result = await assembly(env, undefined, url, row.expected_speakers);
          } catch {
            throw new Error("SUBMISSION_UNCERTAIN");
          }
          await env.DB.prepare(
            "UPDATE meeting_processing SET provider_job_id = ? WHERE meeting_id = ?",
          )
            .bind(result.id, id)
            .run();
          return result.id;
        },
      );
      if (job) {
        let ready = false;
        for (let attempt = 0; attempt < 360; attempt++) {
          const status = await step.do(
            `poll-${attempt}`,
            {
              retries: {
                limit: 3,
                delay: "15 seconds",
                backoff: "exponential",
              },
              timeout: "90 seconds",
            },
            async () => {
              const result = await assembly(env, job);
              if (result.status === "completed") {
                const transcript = normalize(result);
                if (!transcript.segments.length) return "no-speech";
                const key = `results/${id}/transcript.json`;
                await env.RECORDINGS.put(key, JSON.stringify(transcript), {
                  httpMetadata: { contentType: "application/json" },
                });
                await env.DB.prepare(
                  "UPDATE meeting_processing SET transcript_key = ? WHERE meeting_id = ?",
                )
                  .bind(key, id)
                  .run();
              }
              return result.status;
            },
          );
          if (status === "completed") {
            ready = true;
            break;
          }
          if (status === "error") throw new Error("TRANSCRIPTION_FAILED");
          if (status === "no-speech") throw new Error("NO_SPEECH");
          await step.sleep(`wait-${attempt}`, "30 seconds");
        }
        if (!ready) throw new Error("TRANSCRIPTION_TIMEOUT");
      }
      await step.do(
        "generate-bilingual-notes",
        { retries: { limit: 0, delay: "10 seconds" }, timeout: "5 minutes" },
        async () => {
          await env.DB.prepare(
            "UPDATE meetings SET status = 'generating', updated_at = ? WHERE id = ?",
          )
            .bind(new Date().toISOString(), id)
            .run();
          const row = await read();
          if (!row?.transcript_key) throw new Error("TRANSCRIPT_MISSING");
          if (row.notes_key) return;
          const object = await env.RECORDINGS.get(row.transcript_key);
          if (!object) throw new Error("TRANSCRIPT_MISSING");
          const transcript = transcriptSchema.parse(await object.json());
          let generated;
          try {
            generated = await generateNotes(env, transcript);
          } catch (e) {
            throw new Error(
              e instanceof Error &&
              ["INVALID_EVIDENCE", "TRANSCRIPT_TOO_LONG"].includes(e.message)
                ? e.message
                : "NOTES_FAILED",
            );
          }
          const key = `results/${id}/notes.json`;
          await env.RECORDINGS.put(key, JSON.stringify(generated.notes), {
            httpMetadata: { contentType: "application/json" },
          });
          await env.DB.prepare(
            "UPDATE meeting_processing SET notes_key = ?, usage_json = ? WHERE meeting_id = ?",
          )
            .bind(
              key,
              JSON.stringify({ ...generated.usage, model: generated.model }),
              id,
            )
            .run();
        },
      );
      await step.do(
        "review-decisions-actions",
        { retries: { limit: 0, delay: "10 seconds" }, timeout: "3 minutes" },
        async () => {
          const row = await read();
          if (!row?.notes_key || !row.transcript_key)
            throw new Error("TRANSCRIPT_MISSING");
          const [text, draft] = await Promise.all([
            env.RECORDINGS.get(row.transcript_key),
            env.RECORDINGS.get(row.notes_key),
          ]);
          if (!text || !draft) throw new Error("TRANSCRIPT_MISSING");
          const transcript = transcriptSchema.parse(await text.json());
          const candidate = notesSchema.parse(await draft.json());
          let reviewed;
          try {
            reviewed = await reviewNotes(env, transcript, candidate);
          } catch (error) {
            console.warn(
              JSON.stringify({
                stage: "notes_review",
                type: error instanceof Error ? error.name : "unknown",
                status:
                  typeof error === "object" && error && "statusCode" in error
                    ? error.statusCode
                    : undefined,
              }),
            );
            throw new Error(
              error instanceof Error && error.message === "INVALID_EVIDENCE"
                ? "INVALID_EVIDENCE"
                : "NOTES_REVIEW_FAILED",
            );
          }
          await env.RECORDINGS.put(
            `results/${id}/audit-${event.instanceId}.json`,
            JSON.stringify(reviewed.audit),
            { httpMetadata: { contentType: "application/json" } },
          );
          const previous = await env.DB.prepare(
            "SELECT usage_json FROM meeting_processing WHERE meeting_id = ?",
          )
            .bind(id)
            .first<{ usage_json: string | null }>();
          await env.DB.prepare(
            "UPDATE meeting_processing SET usage_json = ? WHERE meeting_id = ?",
          )
            .bind(
              JSON.stringify({
                generation: previous?.usage_json
                  ? JSON.parse(previous.usage_json)
                  : null,
                review: reviewed.usage,
              }),
              id,
            )
            .run();
          const notes = applyApprovals(
            candidate,
            transcript,
            reviewed.audit.approvals,
          );
          await env.RECORDINGS.put(row.notes_key, JSON.stringify(notes), {
            httpMetadata: { contentType: "application/json" },
          });
        },
      );
      await step.do("complete", async () => {
        const now = new Date().toISOString();
        await env.DB.batch([
          env.DB.prepare(
            "UPDATE meeting_processing SET completed_at = ?, error_code = NULL WHERE meeting_id = ?",
          ).bind(now, id),
          env.DB.prepare(
            "UPDATE meetings SET status = 'completed', updated_at = ? WHERE id = ?",
          ).bind(now, id),
        ]);
      });
    } catch (error) {
      const known = [
        "SUBMISSION_UNCERTAIN",
        "AUDIO_MISSING",
        "NO_SPEECH",
        "TRANSCRIPTION_FAILED",
        "TRANSCRIPTION_TIMEOUT",
        "TRANSCRIPT_MISSING",
        "TRANSCRIPT_TOO_LONG",
        "INVALID_EVIDENCE",
        "NOTES_FAILED",
        "NOTES_REVIEW_FAILED",
        "STALE_RUN",
        "LOCAL_UPLOAD_FAILED",
        "LOCAL_PROCESSING_DISABLED",
      ];
      const code =
        error instanceof Error && known.includes(error.message)
          ? error.message
          : "PROCESSING_FAILED";
      await step.do("save-failure", async () => {
        await env.DB.batch([
          env.DB.prepare(
            "UPDATE meeting_processing SET error_code = ? WHERE meeting_id = ? AND workflow_id = ?",
          ).bind(code, id, event.instanceId),
          env.DB.prepare(
            "UPDATE meetings SET status = 'failed', updated_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM meeting_processing WHERE meeting_id = ? AND workflow_id = ?)",
          ).bind(new Date().toISOString(), id, id, event.instanceId),
        ]);
      });
      // Keep provider data and keys out of Workflow error logs.
      throw new Error(code);
    }
  }
}
