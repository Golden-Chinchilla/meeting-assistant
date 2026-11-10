import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { meetingInputSchema, type MeetingStatus } from '../../shared/schemas';
import type { AppEnv } from '../env';
import { requireSession } from '../services/auth';
import { audioRoutes } from './audio';
import { speakerRoutes } from "./speakers";
import { noteRoutes } from './notes';
import { processingRoutes } from './processing';
import { liveRoutes } from './live';

export interface Row {
  id: string; title: string; status: MeetingStatus;
  created_at: string; updated_at: string; audio_key: string | null;
  audio_name: string | null; audio_type: string | null; audio_size: number | null; audio_duration_ms: number | null;
}
export const present = (row: Row) => ({
  id: row.id, title: row.title, status: row.status,
  createdAt: row.created_at, updatedAt: row.updated_at,
  audio: row.audio_key ? { name: row.audio_name ?? '录音', mime: row.audio_type ?? 'audio/mpeg', size: row.audio_size ?? 0, durationMs: row.audio_duration_ms } : null,
});
const cursorSchema = z.object({ createdAt: z.string().datetime(), id: z.string().uuid() });
export async function ownedMeeting(c: import('hono').Context<AppEnv>) {
  const id = c.req.param('id');
  if (!z.string().uuid().safeParse(id).success) throw new HTTPException(404);
  const row = await c.env.DB.prepare('SELECT * FROM meetings WHERE id = ? AND user_id = ?')
    .bind(id, c.get('userId')).first<Row>();
  if (!row) throw new HTTPException(404);
  return row;
}
export const meetingRoutes = new Hono<AppEnv>();
meetingRoutes.use('*', requireSession);
meetingRoutes.get('/', async (c) => {
  let cursor: z.infer<typeof cursorSchema> | undefined;
  const encoded = c.req.query('cursor');
  if (encoded) {
    try {
      if (encoded.length > 300) throw new Error('Invalid cursor');
      cursor = cursorSchema.parse(JSON.parse(atob(encoded)));
    } catch { throw new HTTPException(400); }
  }
  const query = cursor
    ? c.env.DB.prepare(`SELECT * FROM meetings WHERE user_id = ? AND (created_at < ? OR (created_at = ? AND id < ?))
        ORDER BY created_at DESC, id DESC LIMIT 21`).bind(c.get('userId'), cursor.createdAt, cursor.createdAt, cursor.id)
    : c.env.DB.prepare('SELECT * FROM meetings WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 21').bind(c.get('userId'));
  const { results } = await query.all<Row>();
  const rows = results.slice(0, 20);
  const last = rows.at(-1);
  const nextCursor = results.length > 20 && last
    ? btoa(JSON.stringify({ createdAt: last.created_at, id: last.id })) : null;
  return c.json({ meetings: rows.map(present), nextCursor });
});
meetingRoutes.post('/', async (c) => {
  const input = meetingInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) throw new HTTPException(400);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const row = await c.env.DB.prepare(`INSERT INTO meetings (id, user_id, title, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?) RETURNING *`).bind(id, c.get('userId'), input.data.title, now, now).first<Row>();
  if (!row) throw new HTTPException(500);
  return c.json({ meeting: present(row) }, 201);
});
meetingRoutes.get('/:id', async (c) => c.json({ meeting: present(await ownedMeeting(c)) }));
meetingRoutes.patch('/:id', async (c) => {
  const input = meetingInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) throw new HTTPException(400);
  const original = await ownedMeeting(c);
  const row = await c.env.DB.prepare('UPDATE meetings SET title = ?, updated_at = ? WHERE id = ? AND user_id = ? RETURNING *')
    .bind(input.data.title, new Date().toISOString(), original.id, c.get('userId')).first<Row>();
  if (!row) throw new HTTPException(404);
  return c.json({ meeting: present(row) });
});
meetingRoutes.delete('/:id', async (c) => {
  const row = await ownedMeeting(c);
  // Until audio cleanup exists, only empty drafts can be deleted safely.
  if (row.audio_key || row.status !== 'draft') throw new HTTPException(409);
  const deleted = await c.env.DB.prepare("DELETE FROM meetings WHERE id = ? AND user_id = ? AND status = 'draft' AND audio_key IS NULL AND NOT EXISTS (SELECT 1 FROM audio_uploads WHERE meeting_id = meetings.id) RETURNING id")
    .bind(row.id, c.get('userId')).first();
  if (!deleted) throw new HTTPException(409);
  // Live replies may exist even when the original meeting audio was never uploaded.
  c.executionCtx.waitUntil((async () => {
    let cursor: string | undefined;
    do {
      const list = await c.env.RECORDINGS.list({ prefix: `meetings/${row.id}/live/`, limit: 1000, cursor });
      if (list.objects.length) await c.env.RECORDINGS.delete(list.objects.map(object => object.key));
      cursor = list.truncated ? list.cursor : undefined;
    } while (cursor);
  })());
  return c.body(null, 204);
});

meetingRoutes.route('/', audioRoutes);

meetingRoutes.route('/', processingRoutes);

meetingRoutes.route('/', noteRoutes);

meetingRoutes.route('/', speakerRoutes);
meetingRoutes.route('/', liveRoutes);
