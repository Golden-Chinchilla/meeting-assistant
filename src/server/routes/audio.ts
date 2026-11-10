import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { PART_SIZE, audioInputSchema, audioType, receiptSchema } from '../../shared/audio';
import type { AppEnv } from '../env';
import { ownedMeeting, present } from './meetings';
import { presignPart } from '../services/storage';

interface UploadRow {
  id: string; meeting_id: string; object_key: string; upload_id: string | null;
  name: string; size: number; mime: string; duration_ms: number | null; fingerprint: string;
  state: 'initializing' | 'uploading' | 'finalizing' | 'ready' | 'aborting' | 'removing'; created_at: number;
}
const problem = (status: 400 | 404 | 409 | 413 | 415 | 416 | 503, message: string): never => {
  throw new HTTPException(status, { message });
};
function local(c: Context<AppEnv>) {
  return c.env.APP_ENV === 'development' && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(c.req.url).hostname);
}
async function current(c: Context<AppEnv>) {
  const meeting = await ownedMeeting(c);
  const row = await c.env.DB.prepare('SELECT * FROM audio_uploads WHERE meeting_id = ?').bind(meeting.id).first<UploadRow>();
  return { meeting, row };
}
async function upload(c: Context<AppEnv>) {
  const value = await current(c);
  if (!value.row || value.row.id !== c.req.param('uploadId')) return problem(404, '上传任务不存在。');
  return { meeting: value.meeting, row: value.row };
}
async function view(c: Context<AppEnv>, row: UploadRow) {
  const parts = await c.env.DB.prepare('SELECT part_number AS partNumber, etag FROM audio_upload_parts WHERE upload_id = ? ORDER BY part_number')
    .bind(row.id).all<{ partNumber: number; etag: string }>();
  return { id: row.id, name: row.name, size: row.size, mime: row.mime, durationMs: row.duration_ms,
    fingerprint: row.fingerprint, state: row.state, partSize: PART_SIZE, parts: parts.results };
}
function partNumber(c: Context<AppEnv>, row: UploadRow) {
  const value = Number(c.req.param('part'));
  if (!Number.isInteger(value) || value < 1 || value > Math.ceil(row.size / PART_SIZE)) return problem(400, '分片编号无效。');
  return value;
}
function multipart(c: Context<AppEnv>, row: UploadRow) {
  if (!row.upload_id) return problem(409, '上传任务尚未准备好，请稍后重试。');
  return c.env.RECORDINGS.resumeMultipartUpload(row.object_key, row.upload_id);
}
async function saveReceipt(c: Context<AppEnv>, row: UploadRow, part: number, etag: string) {
  // State may have changed while the object was in flight; never record a stale receipt.
  await c.env.DB.prepare(`INSERT INTO audio_upload_parts (upload_id, part_number, etag)
    SELECT ?, ?, ? WHERE EXISTS(SELECT 1 FROM audio_uploads WHERE id = ? AND state = 'uploading')
    ON CONFLICT(upload_id, part_number) DO UPDATE SET etag = excluded.etag`)
    .bind(row.id, part, etag, row.id).run();
}
function validHeader(bytes: Uint8Array, mime: string) {
  const text = new TextDecoder('latin1').decode(bytes);
  if (mime === 'audio/wav') return text.startsWith('RIFF') && text.slice(8, 12) === 'WAVE';
  if (mime === 'audio/mp4') return text.slice(4, 8) === 'ftyp';
  if (mime === 'audio/webm') return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3 && text.includes('webm');
  return text.startsWith('ID3') || (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) !== 0);
}

// Authentication is applied by meetingRoutes before this router is mounted.
export const audioRoutes = new Hono<AppEnv>();
audioRoutes.get('/:id/upload', async (c) => {
  const { row } = await current(c);
  return c.json({ upload: row ? await view(c, row) : null });
});
audioRoutes.post('/:id/upload', async (c) => {
  const input = audioInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return problem(400, '仅支持 MP3、WAV、M4A、MP4 音频或 WebM，文件大小为 44 字节至 1 GiB。');
  const { meeting, row: existing } = await current(c);
  if (meeting.audio_key) {
    if (existing?.state === 'ready' && existing.fingerprint === input.data.fingerprint && existing.size === input.data.size && existing.name === input.data.name)
      return c.json({ upload: await view(c, existing) });
    return problem(409, '此会议已有录音；请先移除原录音再上传。');
  }
  if (existing) {
    if (existing.state === 'initializing') return problem(409, '正在准备上传，请稍后重试；若长时间无响应可取消上传。');
    if (existing.fingerprint !== input.data.fingerprint || existing.size !== input.data.size || existing.name !== input.data.name)
      return problem(409, '已有另一份文件的上传任务，请先取消再选择新文件。');
    return c.json({ upload: await view(c, existing) });
  }
  if (!['draft', 'uploading'].includes(meeting.status)) return problem(409, '当前会议状态不允许上传。');
  const id = crypto.randomUUID();
  const objectKey = `${c.get('userId')}/${meeting.id}/${id}`;
  const mime = audioType(input.data.name)!;
  const claimed = await c.env.DB.prepare(`INSERT INTO audio_uploads
    (id, meeting_id, object_key, name, mime, size, duration_ms, fingerprint, state, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'initializing', ?) ON CONFLICT(meeting_id) DO NOTHING RETURNING id`)
    .bind(id, meeting.id, objectKey, input.data.name, mime, input.data.size, input.data.durationMs, input.data.fingerprint, Date.now()).first();
  if (!claimed) return problem(409, '另一请求正在创建上传任务，请重试。');
  let created: R2MultipartUpload | undefined;
  try {
    created = await c.env.RECORDINGS.createMultipartUpload(objectKey, { httpMetadata: { contentType: mime } });
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE audio_uploads SET upload_id = ?, state = 'uploading' WHERE id = ?").bind(created.uploadId, id),
      c.env.DB.prepare("UPDATE meetings SET status = 'uploading', updated_at = ? WHERE id = ? AND user_id = ? AND audio_key IS NULL")
        .bind(new Date().toISOString(), meeting.id, c.get('userId')),
    ]);
  } catch {
    if (created) await created.abort().catch(() => {});
    await c.env.DB.prepare('DELETE FROM audio_uploads WHERE id = ?').bind(id).run();
    return problem(503, '暂时无法创建上传任务，请稍后重试。');
  }
  const row = await c.env.DB.prepare('SELECT * FROM audio_uploads WHERE id = ?').bind(id).first<UploadRow>();
  return c.json({ upload: await view(c, row!) }, 201);
});
audioRoutes.post('/:id/uploads/:uploadId/parts/:part/sign', async (c) => {
  const { row } = await upload(c);
  if (row.state !== 'uploading') return problem(409, '上传任务当前不能接收分片。');
  const part = partNumber(c, row);
  if (local(c)) return c.json({ url: `/api/meetings/${row.meeting_id}/uploads/${row.id}/parts/${part}`, direct: false });
  try {
    const url = await presignPart(c.env, row.object_key, row.upload_id!, part, Math.min(PART_SIZE, row.size - (part - 1) * PART_SIZE));
    return c.json({ url, direct: true });
  } catch (error) {
    console.error('R2_SIGNING_FAILED', {
      name: error instanceof Error ? error.name : 'unknown',
      frames: error instanceof Error ? error.stack?.split('\n').slice(1, 4) : [],
    });
    return problem(503, '上传签名配置不可用，请联系维护者。');
  }
});
audioRoutes.put('/:id/uploads/:uploadId/parts/:part', async (c) => {
  if (!local(c)) return problem(404, '请使用签名地址上传。');
  const { row } = await upload(c);
  if (row.state !== 'uploading') return problem(409, '上传任务当前不能接收分片。');
  const part = partNumber(c, row);
  const expected = Math.min(PART_SIZE, row.size - (part - 1) * PART_SIZE);
  if (Number(c.req.header('Content-Length')) !== expected || !c.req.raw.body) return problem(400, '分片长度不匹配。');
  const result = await multipart(c, row).uploadPart(part, c.req.raw.body);
  await saveReceipt(c, row, part, result.etag);
  return c.json({ etag: result.etag });
});
audioRoutes.post('/:id/uploads/:uploadId/parts/:part/receipt', async (c) => {
  const { row } = await upload(c);
  if (row.state !== 'uploading') return problem(409, '上传任务当前不能接收分片。');
  const input = receiptSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return problem(400, '分片回执无效。');
  await saveReceipt(c, row, partNumber(c, row), input.data.etag);
  return c.body(null, 204);
});
audioRoutes.post('/:id/uploads/:uploadId/complete', async (c) => {
  const { row, meeting } = await upload(c);
  if (row.state === 'ready' && meeting.audio_key === row.object_key) return c.json({ meeting: present(meeting) });
  if (!['uploading', 'finalizing'].includes(row.state)) return problem(409, '上传任务无法完成。');
  const { results: parts } = await c.env.DB.prepare('SELECT part_number AS partNumber, etag FROM audio_upload_parts WHERE upload_id = ? ORDER BY part_number')
    .bind(row.id).all<R2UploadedPart>();
  if (parts.length !== Math.ceil(row.size / PART_SIZE) || parts.some((part, index) => part.partNumber !== index + 1))
    return problem(409, '分片尚未全部上传，请继续上传。');
  const claim = await c.env.DB.prepare("UPDATE audio_uploads SET state = 'finalizing' WHERE id = ? AND state IN ('uploading', 'finalizing') RETURNING id").bind(row.id).first();
  if (!claim) return problem(409, '上传任务状态已改变，请刷新。');
  // A retry after R2 completion/D1 failure must reuse the finished object.
  let object = await c.env.RECORDINGS.head(row.object_key);
  if (!object) {
    try { object = await multipart(c, row).complete(parts); }
    catch {
      object = await c.env.RECORDINGS.head(row.object_key);
      if (!object) {
        await c.env.DB.prepare("UPDATE audio_uploads SET state = 'uploading' WHERE id = ? AND state = 'finalizing'").bind(row.id).run();
        return problem(503, '合并分片失败，可重试保存或取消后重新上传。');
      }
    }
  }
  const header = await c.env.RECORDINGS.get(row.object_key, { range: { offset: 0, length: Math.min(object.size, 4096) } });
  const bytes = header ? new Uint8Array(await header.arrayBuffer()) : new Uint8Array();
  if (object.size !== row.size || !validHeader(bytes, row.mime)) {
    await c.env.RECORDINGS.delete(row.object_key);
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE audio_uploads SET state = 'aborting' WHERE id = ?").bind(row.id),
      c.env.DB.prepare("UPDATE meetings SET status = 'draft' WHERE id = ? AND audio_key IS NULL").bind(meeting.id),
    ]);
    return problem(415, '文件内容或实际大小不符合所选音频格式，请取消任务后选择有效音频。');
  }
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE meetings SET audio_key = ?, audio_name = ?, audio_type = ?, audio_size = ?, audio_duration_ms = ?,
      status = 'queued', updated_at = ? WHERE id = ? AND user_id = ? AND audio_key IS NULL`)
      .bind(row.object_key, row.name, row.mime, row.size, row.duration_ms, new Date().toISOString(), meeting.id, c.get('userId')),
    c.env.DB.prepare("UPDATE audio_uploads SET state = 'ready' WHERE id = ?").bind(row.id),
  ]);
  return c.json({ meeting: present(await ownedMeeting(c)) });
});
audioRoutes.delete('/:id/uploads/:uploadId', async (c) => {
  const { row, meeting } = await upload(c);
  if (meeting.audio_key || row.state === 'ready' || row.state === 'removing') return problem(409, '录音已保存，请使用移除录音操作。');
  if (row.state === 'initializing' && Date.now() - row.created_at < 60_000) return problem(409, '上传正在初始化，请稍后再取消。');
  // Do not race a live finalizer. A failed finalization can be retried to finish first.
  if (row.state === 'finalizing') return problem(409, '正在保存录音，请先重试保存。');
  const claim = await c.env.DB.prepare("UPDATE audio_uploads SET state = 'aborting' WHERE id = ? AND state IN ('initializing','uploading','aborting') RETURNING id").bind(row.id).first();
  if (!claim) return problem(409, '任务已改变，请刷新。');
  if (row.upload_id) await multipart(c, row).abort().catch(() => {});
  await c.env.RECORDINGS.delete(row.object_key);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM audio_uploads WHERE id = ?').bind(row.id),
    c.env.DB.prepare("UPDATE meetings SET status = 'draft', updated_at = ? WHERE id = ? AND audio_key IS NULL")
      .bind(new Date().toISOString(), meeting.id),
  ]);
  return c.body(null, 204);
});
audioRoutes.delete('/:id/audio', async (c) => {
  const { row, meeting } = await current(c);
  if (!meeting.audio_key) return c.body(null, 204);
  if (!row || !['ready', 'removing'].includes(row.state) || meeting.status !== 'queued') return problem(409, '录音正在处理中，暂时无法移除。');
  const claimed = await c.env.DB.prepare("UPDATE audio_uploads SET state = 'removing' WHERE id = ? AND state IN ('ready','removing') AND EXISTS (SELECT 1 FROM meetings WHERE id = audio_uploads.meeting_id AND status = 'queued') RETURNING id").bind(row.id).first();
  if (!claimed) return problem(409, '录音状态已改变。');
  await c.env.RECORDINGS.delete(meeting.audio_key);
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE meetings SET audio_key = NULL, audio_name = NULL, audio_type = NULL, audio_size = NULL,
      audio_duration_ms = NULL, status = 'draft', updated_at = ? WHERE id = ? AND audio_key = ?`)
      .bind(new Date().toISOString(), meeting.id, meeting.audio_key),
    c.env.DB.prepare('DELETE FROM audio_uploads WHERE id = ?').bind(row.id),
  ]);
  return c.body(null, 204);
});
async function playback(c: Context<AppEnv>) {
  const meeting = await ownedMeeting(c);
  if (!meeting.audio_key) return problem(404, '会议尚未保存录音。');
  const head = await c.env.RECORDINGS.head(meeting.audio_key);
  if (!head) return problem(404, '录音暂不可用，请刷新后重试。');
  let range: { offset: number; length: number } | undefined;
  const value = c.req.header('Range');
  if (value && (!c.req.header('If-Range') || c.req.header('If-Range') === head.httpEtag)) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(value);
    if (!match || (!match[1] && !match[2])) { c.header('Content-Range', `bytes */${head.size}`); return c.body(null, 416); }
    const offset = match[1] ? Number(match[1]) : Math.max(0, head.size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), head.size - 1) : head.size - 1;
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(end) || offset >= head.size || end < offset) {
      c.header('Content-Range', `bytes */${head.size}`); return c.body(null, 416);
    }
    range = { offset, length: end - offset + 1 };
  }
  const headers = new Headers({
    'Content-Type': meeting.audio_type ?? 'application/octet-stream',
    'Content-Length': String(range?.length ?? head.size), 'Accept-Ranges': 'bytes', ETag: head.httpEtag,
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(meeting.audio_name ?? 'recording')}`,
  });
  if (range) headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
  if (c.req.method === 'HEAD') return new Response(null, { status: range ? 206 : 200, headers });
  const object = await c.env.RECORDINGS.get(meeting.audio_key, range ? { range } : undefined);
  if (!object) return problem(404, '录音暂不可用。');
  return new Response(object.body, { status: range ? 206 : 200, headers });
}
audioRoutes.on(['GET', 'HEAD'], '/:id/audio', playback);
