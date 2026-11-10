import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { speakerNameInputSchema } from "../../shared/speakers";
import { transcriptSchema } from "../../shared/processing";
import type { AppEnv } from "../env";
import { ownedMeeting } from "./meetings";

export const speakerRoutes = new Hono<AppEnv>();
async function speakers(c: import("hono").Context<AppEnv>, meetingId: string) {
  const row = await c.env.DB.prepare("SELECT transcript_key FROM meeting_processing WHERE meeting_id = ?")
    .bind(meetingId).first<{ transcript_key: string | null }>();
  const object = row?.transcript_key ? await c.env.RECORDINGS.get(row.transcript_key) : null;
  if (!object) return [];
  return [...new Set(transcriptSchema.parse(await object.json()).segments.map(segment => segment.speaker))];
}
speakerRoutes.get("/:id/speakers", async c => {
  const meeting = await ownedMeeting(c);
  const ids = await speakers(c, meeting.id);
  const { results } = await c.env.DB.prepare("SELECT speaker, name, version FROM meeting_speakers WHERE meeting_id = ?")
    .bind(meeting.id).all<{ speaker: string; name: string | null; version: number }>();
  const names = new Map(results.map(row => [row.speaker, row]));
  return c.json({ speakers: ids.map(speaker => names.get(speaker) ?? { speaker, name: null, version: 0 }) });
});
speakerRoutes.patch("/:id/speakers/:speaker", async c => {
  const meeting = await ownedMeeting(c);
  const input = speakerNameInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) throw new HTTPException(400);
  const speaker = c.req.param("speaker");
  if (!(await speakers(c, meeting.id)).includes(speaker)) throw new HTTPException(404);
  const now = new Date().toISOString();
  const row = input.data.expectedVersion === 0
    ? await c.env.DB.prepare(`INSERT INTO meeting_speakers (meeting_id, speaker, name, version, updated_at)
        VALUES (?, ?, ?, 1, ?) ON CONFLICT(meeting_id, speaker) DO NOTHING RETURNING speaker, name, version`)
        .bind(meeting.id, speaker, input.data.name, now).first()
    : await c.env.DB.prepare(`UPDATE meeting_speakers SET name = ?, version = version + 1, updated_at = ?
        WHERE meeting_id = ? AND speaker = ? AND version = ? RETURNING speaker, name, version`)
        .bind(input.data.name, now, meeting.id, speaker, input.data.expectedVersion).first();
  if (!row) throw new HTTPException(409, { message: "说话人名称已有更新，请刷新后重试。" });
  return c.json(row);
});
