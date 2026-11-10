import { Hono } from "hono";
import { processInputSchema } from "../../shared/processing";
import { readableSegment } from "../services/transcript-text";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../env";
import { ownedMeeting } from "./meetings";
import type { ProcessingRow } from "../workflows/processing";
import { notesSchema, transcriptSchema } from "../../shared/processing";
import { ensureNotes, listNotes, overlayNotes } from "../services/note-store";
export const processingRoutes = new Hono<AppEnv>();
processingRoutes.post("/:id/process", async (c) => {
  const meeting = await ownedMeeting(c);
  const input = processInputSchema.safeParse(
    await c.req.json().catch(() => null),
  );
  if (!input.success) throw new HTTPException(400);
  const existing = await c.env.DB.prepare(
    "SELECT * FROM meeting_processing WHERE meeting_id = ?",
  )
    .bind(meeting.id)
    .first<ProcessingRow>();
  if (
    input.data.speakersExpected !== undefined &&
    existing &&
    (existing.provider_job_id || existing.submission_started) &&
    input.data.speakersExpected !== existing.expected_speakers
  )
    throw new HTTPException(409, {
      message: "已经提交的转写任务不能更改说话人数，请新建会议重新处理。",
    });
  if (meeting.status === "completed") return c.json({ started: false });
  const localHost = ["127.0.0.1", "localhost", "[::1]"].includes(
    new URL(c.req.url).hostname,
  );
  const localPaid =
    c.env.APP_ENV !== "production" && c.env.ALLOW_LOCAL_PROCESSING === "true";
  if (
    !c.env.ASSEMBLYAI_API_KEY ||
    !c.env.AI_GATEWAY_API_KEY ||
    !c.env.MEETING_PROCESSING ||
    (c.env.APP_ENV !== "production" && !localPaid) ||
    (localHost && !localPaid)
  ) {
    throw new HTTPException(503, {
      message:
        "AI 处理未开启。线上需配置模型密钥；本地付费验收需显式开启 ALLOW_LOCAL_PROCESSING。",
    });
  }
  if (localPaid && (meeting.audio_size ?? 0) > 64 * 1024 * 1024)
    throw new HTTPException(413, {
      message: "本地付费验收仅支持不超过 64 MiB 的短录音。",
    });

  if (
    existing?.error_code === "SUBMISSION_UNCERTAIN" &&
    !existing.provider_job_id
  )
    throw new HTTPException(409, {
      message:
        "语音任务提交结果不确定。为避免重复计费，请管理员先在 AssemblyAI 控制台核对任务并恢复任务 ID。",
    });
  if (
    !meeting.audio_key ||
    !["queued", "failed", "transcribing", "generating"].includes(meeting.status)
  )
    throw new HTTPException(409, { message: "请先完成录音上传。" });
  const runId = crypto.randomUUID();
  const now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO meeting_processing (meeting_id, workflow_id, started_at, expected_speakers)
      SELECT id, ?, ?, ? FROM meetings WHERE id = ? AND status IN ('queued','failed') AND EXISTS (SELECT 1 FROM audio_uploads WHERE meeting_id = meetings.id AND state = 'ready')
      ON CONFLICT(meeting_id) DO UPDATE SET workflow_id = excluded.workflow_id, started_at = excluded.started_at, error_code = NULL, completed_at = NULL, expected_speakers = CASE WHEN meeting_processing.provider_job_id IS NULL AND meeting_processing.submission_started = 0 THEN excluded.expected_speakers ELSE meeting_processing.expected_speakers END`,
    ).bind(
      runId,
      now,
      input.data.speakersExpected === undefined
        ? (existing?.expected_speakers ?? null)
        : input.data.speakersExpected,
      meeting.id,
    ),
    c.env.DB.prepare(
      "UPDATE meetings SET status = 'transcribing', updated_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM meeting_processing WHERE meeting_id = ? AND workflow_id = ?)",
    ).bind(now, meeting.id, meeting.id, runId),
  ]);
  const row = await c.env.DB.prepare(
    "SELECT * FROM meeting_processing WHERE meeting_id = ?",
  )
    .bind(meeting.id)
    .first<ProcessingRow>();
  if (!row) throw new HTTPException(409);
  if (
    input.data.speakersExpected !== undefined &&
    input.data.speakersExpected !== row.expected_speakers
  )
    throw new HTTPException(409, {
      message: "其他请求已采用不同的说话人数启动，请刷新状态。",
    });
  // Stable run ID makes repeated clicks and recovery after an interrupted HTTP response safe.
  try {
    await c.env.MEETING_PROCESSING.create({
      id: row.workflow_id,
      params: { meetingId: meeting.id },
    });
  } catch {
    try {
      await (await c.env.MEETING_PROCESSING.get(row.workflow_id)).status();
    } catch {
      throw new HTTPException(503, {
        message: "后台任务暂未启动，请再次点击继续处理。",
      });
    }
  }
  return c.json({ started: true }, 202);
});
processingRoutes.get("/:id/processing", async (c) => {
  const meeting = await ownedMeeting(c);
  const row = await c.env.DB.prepare(
    "SELECT * FROM meeting_processing WHERE meeting_id = ?",
  )
    .bind(meeting.id)
    .first<ProcessingRow>();
  const object =
    row?.notes_key && meeting.status === "completed"
      ? await c.env.RECORDINGS.get(row.notes_key)
      : null;
  const notes = object ? notesSchema.parse(await object.json()) : null;
  if (notes && row?.notes_key)
    await ensureNotes(c.env, meeting.id, row.notes_key, notes);
  const editableNotes = notes ? await listNotes(c.env.DB, meeting.id) : [];
  return c.json({
    speakersExpected: row?.expected_speakers ?? null,
    editableNotes,
    status: meeting.status,
    errorCode: row?.error_code ?? null,
    startedAt: row?.started_at ?? null,
    completedAt: row?.completed_at ?? null,
    hasTranscript: Boolean(row?.transcript_key),
    notes: notes ? overlayNotes(notes, editableNotes) : null,
  });
});
processingRoutes.get("/:id/transcript", async (c) => {
  const meeting = await ownedMeeting(c);
  const offset = Number(c.req.query("offset") ?? "0");
  if (!Number.isSafeInteger(offset) || offset < 0) throw new HTTPException(400);
  const row = await c.env.DB.prepare(
    "SELECT transcript_key FROM meeting_processing WHERE meeting_id = ?",
  )
    .bind(meeting.id)
    .first<{ transcript_key: string | null }>();
  const object = row?.transcript_key
    ? await c.env.RECORDINGS.get(row.transcript_key)
    : null;
  if (!object) throw new HTTPException(404);
  const transcript = transcriptSchema.parse(await object.json());
  const next = offset + 100 < transcript.segments.length ? offset + 100 : null;
  return c.json({
    ...transcript,
    segments: transcript.segments
      .slice(offset, offset + 100)
      .map(readableSegment),
    total: transcript.segments.length,
    next,
  });
});
