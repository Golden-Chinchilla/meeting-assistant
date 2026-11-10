import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { speakerNameInputSchema } from "../../shared/speakers";
import { transcriptSchema } from "../../shared/processing";
import type { AppEnv } from "../env";
import { ownedMeeting } from "./meetings";

export const speakerRoutes = new Hono<AppEnv>();
async function transcriptSegments(c: import("hono").Context<AppEnv>, meetingId: string) {
  const row = await c.env.DB.prepare("SELECT transcript_key FROM meeting_processing WHERE meeting_id = ?")
    .bind(meetingId).first<{ transcript_key: string | null }>();
  const object = row?.transcript_key ? await c.env.RECORDINGS.get(row.transcript_key) : null;
  if (!object) return [];
  return transcriptSchema.parse(await object.json()).segments;
}
speakerRoutes.get("/:id/speakers", async c => {
  const meeting = await ownedMeeting(c);
  const ids = [...new Set((await transcriptSegments(c, meeting.id)).map(segment => segment.speaker))];
  const { results } = await c.env.DB.prepare("SELECT speaker, name, version FROM meeting_speakers WHERE meeting_id = ?")
    .bind(meeting.id).all<{ speaker: string; name: string | null; version: number }>();
  const names = new Map(results.map(row => [row.speaker, row]));
  const { results: overrides } = await c.env.DB.prepare("SELECT segment_id AS segmentId, name, version FROM segment_speaker_names WHERE meeting_id = ? ORDER BY segment_id")
    .bind(meeting.id).all<{ segmentId: number; name: string | null; version: number }>();
  return c.json({ speakers: ids.map(speaker => names.get(speaker) ?? { speaker, name: null, version: 0 }), overrides });
});
speakerRoutes.patch("/:id/speakers/:speaker", async c => {
  const meeting = await ownedMeeting(c);
  const input = speakerNameInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) throw new HTTPException(400);
  const speaker = c.req.param("speaker");
  if (!(await transcriptSegments(c, meeting.id)).some(segment => segment.speaker === speaker)) throw new HTTPException(404);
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

speakerRoutes.patch("/:id/segments/:segmentId/speaker-name", async c => {
  const meeting = await ownedMeeting(c);
  const raw = c.req.param("segmentId");
  const segmentId = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(segmentId) || segmentId < 0) throw new HTTPException(400);
  const input = speakerNameInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) throw new HTTPException(400);
  if (!(await transcriptSegments(c, meeting.id)).some(segment => segment.id === segmentId)) throw new HTTPException(404);
  const now = new Date().toISOString();
  const row = input.data.expectedVersion === 0
    ? await c.env.DB.prepare(`INSERT INTO segment_speaker_names (meeting_id, segment_id, name, version, updated_at)
        VALUES (?, ?, ?, 1, ?) ON CONFLICT(meeting_id, segment_id) DO NOTHING RETURNING segment_id AS segmentId, name, version`)
        .bind(meeting.id, segmentId, input.data.name, now).first()
    : await c.env.DB.prepare(`UPDATE segment_speaker_names SET name = ?, version = version + 1, updated_at = ?
        WHERE meeting_id = ? AND segment_id = ? AND version = ? RETURNING segment_id AS segmentId, name, version`)
        .bind(input.data.name, now, meeting.id, segmentId, input.data.expectedVersion).first();
  if (!row) throw new HTTPException(409, { message: "说话人名称已有更新，请刷新后重试。" });
  return c.json(row);
});
