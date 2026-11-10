import { Hono } from "hono";
import { z } from "zod";
import { HTTPException } from "hono/http-exception";
import {
  noteWriteSchema,
  noteRetrySchema,
  type NoteWrite,
} from "../../shared/notes";
import { notesSchema } from "../../shared/processing";
import type { AppEnv, Env } from "../env";
import { ownedMeeting } from "./meetings";
import {
  ensureNotes,
  readNote,
  readJob,
  saveEdit,
  presentNote,
  type NoteJob,
} from "../services/note-store";
export const noteRoutes = new Hono<AppEnv>();
async function launch(env: Env, job: NoteJob) {
  if (job.status !== "queued") return;
  try {
    await env.NOTE_TRANSLATION.create({
      id: job.id,
      params: { jobId: job.id },
    });
  } catch {
    try {
      await (await env.NOTE_TRANSLATION.get(job.id)).status();
    } catch {
      throw new HTTPException(503, {
        message:
          "修改已保存，后台任务启动结果待确认。请重新提交相同内容以恢复任务。",
      });
    }
  }
}
async function ready(c: import("hono").Context<AppEnv>) {
  const meeting = await ownedMeeting(c);
  if (meeting.status !== "completed") throw new HTTPException(409);
  const marker = await c.env.DB.prepare(
    "SELECT meeting_id FROM note_documents WHERE meeting_id = ?",
  )
    .bind(meeting.id)
    .first();
  if (!marker) {
    const row = await c.env.DB.prepare(
      "SELECT notes_key FROM meeting_processing WHERE meeting_id = ?",
    )
      .bind(meeting.id)
      .first<{ notes_key: string | null }>();
    const object = row?.notes_key
      ? await c.env.RECORDINGS.get(row.notes_key)
      : null;
    if (!object || !row?.notes_key) throw new HTTPException(404);
    await ensureNotes(
      c.env,
      meeting.id,
      row.notes_key,
      notesSchema.parse(await object.json()),
    );
  }
  const itemId = c.req.param("itemId") ?? "";
  const item = await readNote(c.env.DB, meeting.id, itemId);
  if (!item) throw new HTTPException(404);
  return { meeting, item };
}
noteRoutes.patch("/:id/notes/:itemId", async (c) => {
  const { meeting, item } = await ready(c);
  const input = noteWriteSchema.safeParse(await c.req.json().catch(() => null));
  if (
    !input.success ||
    (item.category === "summary" &&
      (input.data.content.owner !== null ||
        input.data.content.deadline !== null))
  )
    throw new HTTPException(400);
  const result = await saveEdit(c.env.DB, meeting.id, item.id, input.data);
  if (!result.accepted || !result.job)
    throw new HTTPException(409, {
      message: "这条纪要已有新版本。你的草稿已保留，请先核对最新内容。",
    });
  await launch(c.env, result.job);
  return c.json(
    { item: presentNote((await readNote(c.env.DB, meeting.id, item.id))!) },
    202,
  );
});
noteRoutes.post("/:id/notes/:itemId/retry", async (c) => {
  const { meeting, item } = await ready(c);
  const input = noteRetrySchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) throw new HTTPException(400);
  const repeated = await readJob(c.env.DB, input.data.requestId);
  if (repeated) {
    if (
      repeated.meeting_id !== meeting.id ||
      repeated.item_id !== item.id ||
      repeated.version !== input.data.expectedVersion + 1
    )
      throw new HTTPException(409);
    await launch(c.env, repeated);
  } else {
    if (
      item.sync_status !== "failed" ||
      item.version !== input.data.expectedVersion ||
      !item.source_language
    )
      throw new HTTPException(409);
    // Do not start another paid call while the previous durable run is still active.
    if (item.active_job_id) {
      try {
        const status = await (
          await c.env.NOTE_TRANSLATION.get(item.active_job_id)
        ).status();
        if (!["complete", "errored", "terminated"].includes(status.status))
          throw new HTTPException(409, {
            message: "上一项翻译任务尚未结束，请稍后重试。",
          });
      } catch (error) {
        if (error instanceof HTTPException) throw error;
        throw new HTTPException(503);
      }
    }
    const content = presentNote(item).content[item.source_language];
    const write: NoteWrite = {
      ...input.data,
      language: item.source_language,
      content,
    };
    const result = await saveEdit(
      c.env.DB,
      meeting.id,
      item.id,
      write,
      "retry",
    );
    if (!result.accepted || !result.job) throw new HTTPException(409);
    await launch(c.env, result.job);
  }
  return c.json(
    { item: presentNote((await readNote(c.env.DB, meeting.id, item.id))!) },
    202,
  );
});
noteRoutes.get("/:id/notes/:itemId/history", async (c) => {
  const { meeting, item } = await ready(c);
  let cursor: { version: number; id: string } | null = null;
  try {
    const raw = c.req.query("cursor");
    if (raw) {
      if (raw.length > 500) throw new Error("CURSOR");
      cursor = z
        .object({
          version: z.number().int().nonnegative(),
          id: z.string().max(200),
        })
        .parse(JSON.parse(atob(raw)));
    }
  } catch {
    throw new HTTPException(400);
  }
  const rows = await c.env.DB.prepare(
    `SELECT * FROM note_revisions WHERE meeting_id = ? AND item_id = ? AND (? IS NULL OR version < ? OR (version = ? AND id < ?)) ORDER BY version DESC, id DESC LIMIT 31`,
  )
    .bind(
      meeting.id,
      item.id,
      cursor?.version ?? null,
      cursor?.version ?? null,
      cursor?.version ?? null,
      cursor?.id ?? null,
    )
    .all<{
      id: string;
      version: number;
      event: string;
      language: "zh" | "en" | null;
      content_json: string;
      created_at: string;
    }>();
  const last = rows.results[29];
  return c.json({
    revisions: rows.results.slice(0, 30).map((r) => ({
      id: r.id,
      version: r.version,
      event: r.event,
      language: r.language,
      content: JSON.parse(r.content_json),
      createdAt: r.created_at,
    })),
    next:
      rows.results.length > 30
        ? btoa(JSON.stringify({ version: last.version, id: last.id }))
        : null,
  });
});
