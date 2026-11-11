import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { ownedMeeting } from './meetings';
import { liveClientSchema, liveQuestionSchema } from '../../shared/live';
import { answerLiveQuestion, liveEnabled, speakLiveAnswer } from '../services/live-assistant';

interface Session { id: string; meeting_id: string; expires_at: number; ended_at: number | null; client_id: string | null }
interface Answer { id: string; session_id: string; question: string; answer: string | null; language: 'zh' | 'en' | null; status: 'pending' | 'completed' | 'failed'; speech_key: string | null }
const publicAnswer = ({ id, session_id, question, answer, language, status }: Answer) => ({ id, sessionId: session_id, question, answer, language, status });
const MAX_SESSION_MS = 2 * 60 * 60 * 1000;
async function session(c: Context<AppEnv>, active = false) {
  await ownedMeeting(c);
  const id = c.req.param('sessionId');
  if (!z.string().uuid().safeParse(id).success) throw new HTTPException(404);
  const row = await c.env.DB.prepare('SELECT * FROM live_sessions WHERE id = ? AND meeting_id = ?')
    .bind(id, c.req.param('id')).first<Session>();
  if (!row) throw new HTTPException(404);
  if (active && (row.ended_at || row.expires_at <= Date.now())) throw new HTTPException(409);
  return row;
}
function enabled(c: Context<AppEnv>) {
  if (!liveEnabled(c.env, c.req.url) || !c.env.ASSEMBLYAI_API_KEY || !c.env.AI_GATEWAY_API_KEY) throw new HTTPException(503);
}

export const liveRoutes = new Hono<AppEnv>();
liveRoutes.get('/:id/live', async c => {
  const meeting = await ownedMeeting(c);
  // Requests interrupted by a runtime shutdown must not stay "pending" forever.
  await c.env.DB.prepare(`UPDATE live_answers SET status = 'failed' WHERE status = 'pending' AND created_at < ?
    AND session_id IN (SELECT id FROM live_sessions WHERE meeting_id = ?)`).bind(Date.now() - 75000, meeting.id).run();
  const s = await c.env.DB.prepare('SELECT * FROM live_sessions WHERE meeting_id = ? ORDER BY created_at DESC LIMIT 1').bind(meeting.id).first<Session>();
  const turns = s ? (await c.env.DB.prepare('SELECT id, text FROM (SELECT rowid, id, text FROM live_turns WHERE session_id = ? ORDER BY rowid DESC LIMIT 40) ORDER BY rowid').bind(s.id).all()).results : [];
  const answers = (await c.env.DB.prepare(`SELECT * FROM (SELECT a.* FROM live_answers a JOIN live_sessions s ON s.id = a.session_id
    WHERE s.meeting_id = ? ORDER BY a.created_at DESC LIMIT 60) ORDER BY created_at`).bind(meeting.id).all<Answer>()).results.map(publicAnswer);
  return c.json({ enabled: liveEnabled(c.env, c.req.url) && !!c.env.ASSEMBLYAI_API_KEY && !!c.env.AI_GATEWAY_API_KEY,
    session: s ? { id: s.id, active: !s.ended_at && s.expires_at > Date.now() } : null, turns, answers });
});
liveRoutes.post('/:id/live', async c => {
  const meeting = await ownedMeeting(c); enabled(c);
  const input = liveClientSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) throw new HTTPException(400);
  // Atomic insertion prevents double-clicks / two devices creating concurrent sessions.
  const now = Date.now(), id = crypto.randomUUID();
  const created = await c.env.DB.prepare(`INSERT INTO live_sessions(id, meeting_id, created_at, expires_at, client_id)
    SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS(SELECT 1 FROM live_sessions WHERE meeting_id = ? AND ended_at IS NULL AND expires_at > ?) RETURNING id`)
    .bind(id, meeting.id, now, now + MAX_SESSION_MS, input.data.clientId, meeting.id, now).first();
  const s = created ?? await c.env.DB.prepare(`UPDATE live_sessions SET client_id = ?, connection_id = NULL, connected_until = 0
    WHERE id = (SELECT id FROM live_sessions WHERE meeting_id = ? AND ended_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1)
    AND connected_until < ? RETURNING id`).bind(input.data.clientId, meeting.id, now, now).first();
  if (!s) throw new HTTPException(409);
  return c.json({ session: s }, created ? 201 : 200);
});
liveRoutes.post('/:id/live/:sessionId/end', async c => {
  const s = await session(c);
  const input = liveClientSchema.partial().safeParse(await c.req.json().catch(() => null));
  if (!input.success) throw new HTTPException(400);
  const ended = await c.env.DB.prepare('UPDATE live_sessions SET ended_at = COALESCE(ended_at, ?) WHERE id = ? AND client_id IS ? RETURNING id')
    .bind(Date.now(), s.id, input.data.clientId ?? null).first();
  if (!ended) throw new HTTPException(409);
  return c.json({ ended: true });
});

liveRoutes.get('/:id/live/:sessionId/socket', async c => {
  // WebSocket upgrades use GET and need their own origin protection.
  if (c.req.header('Origin') !== new URL(c.req.url).origin) throw new HTTPException(403);
  const s = await session(c, true); enabled(c);
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') throw new HTTPException(400);
  const clientId = c.req.query('clientId') ?? null;
  if (clientId !== null && !z.string().uuid().safeParse(clientId).success) throw new HTTPException(400);
  const connectionId = crypto.randomUUID(), now = Date.now();
  const claimed = await c.env.DB.prepare(`UPDATE live_sessions SET connection_id = ?, connected_until = ?
    WHERE id = ? AND client_id IS ? AND connected_until < ? AND ended_at IS NULL AND expires_at > ? RETURNING id`)
    .bind(connectionId, now + 30000, s.id, clientId, now, now).first();
  if (!claimed) throw new HTTPException(409);
  const release = () => c.env.DB.prepare('UPDATE live_sessions SET connected_until = 0 WHERE id = ? AND connection_id = ?').bind(s.id, connectionId).run();
  let upstream: WebSocket;
  try {
    const url = new URL('https://streaming.assemblyai.com/v3/ws');
    url.search = new URLSearchParams({ speech_model: c.env.ASSEMBLYAI_STREAMING_MODEL ?? 'universal-3-6-pro',
      sample_rate: '16000', encoding: 'pcm_s16le', language_codes: JSON.stringify(['zh', 'en']),
      keyterms_prompt: JSON.stringify(['你好会议助手', '你好小会', 'Hey Meeting']) }).toString();
    // A fetch timeout must end after the handshake, not abort the live socket later.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let response: Response;
    try { response = await fetch(url, { headers: { Upgrade: 'websocket', Authorization: c.env.ASSEMBLYAI_API_KEY! }, signal: controller.signal }); }
    finally { clearTimeout(timeout); }
    if (!response.webSocket) throw new Error('STREAM_UNAVAILABLE');
    upstream = response.webSocket;
    upstream.binaryType = 'arraybuffer';
    upstream.accept();
  } catch { await release(); throw new HTTPException(503); }
  const pair = new WebSocketPair(), client = pair[0], server = pair[1];
  server.binaryType = 'arraybuffer';
  server.accept();
  let closed = false, accepting = true, queue = Promise.resolve(), totalBytes = 0, lastControl = 0;
  let windowStart = Date.now(), windowBytes = 0, lastAudioAt = Date.now();
  const send = (data: unknown) => { if (!closed) { try { server.send(JSON.stringify(data)); } catch { /* Socket already closed. */ } } };
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    try { upstream.send(JSON.stringify({ type: 'Terminate' })); upstream.close(1000, 'Ended'); } catch { /* Already closed. */ }
    try { server.close(1000, 'Ended'); } catch { /* Already closed. */ }
    c.executionCtx.waitUntil(queue.then(release));
  };
  // A D1 lease bounds concurrent streams and notices session end while a socket is open.
  const heartbeat = setInterval(() => {
    c.executionCtx.waitUntil((async () => {
      if (Date.now() - lastAudioAt > 15000) { close(); return; }
      const row = await c.env.DB.prepare(`UPDATE live_sessions SET connected_until = ? WHERE id = ? AND connection_id = ?
        AND ended_at IS NULL AND expires_at > ? AND EXISTS(SELECT 1 FROM sessions WHERE token_hash = ? AND user_id = ? AND expires_at > ?)
        RETURNING id`).bind(Date.now() + 30000, s.id, connectionId, Date.now(), c.get('sessionHash'), c.get('userId'), Date.now()).first();
      if (!row) close();
    })().catch(() => { send({ type: 'error', code: 'SESSION_LEASE' }); close(); }));
  }, 10000);
  upstream.addEventListener('message', event => {
    if (typeof event.data !== 'string' || closed) return;
    try {
      const data = JSON.parse(event.data);
      if (data.type === 'Begin') send({ type: 'ready' });
      if (data.type === 'Turn' && accepting && Number.isSafeInteger(data.turn_order) && data.turn_order >= 0 && typeof data.transcript === 'string' && data.transcript.trim()) {
        const text = data.transcript.slice(0, 12000), id = `${connectionId}:${data.turn_order}`;
        if (data.end_of_turn) {
          // Persist before acknowledging: a question can only read durable discussion.
          queue = queue.then(async () => {
            const saved = await c.env.DB.prepare(`INSERT INTO live_turns(session_id, id, text, created_at)
              SELECT ?, ?, ?, ? WHERE EXISTS(SELECT 1 FROM live_sessions WHERE id = ? AND connection_id = ? AND ended_at IS NULL)
              ON CONFLICT(session_id, id) DO UPDATE SET text = excluded.text RETURNING id`).bind(s.id, id, text, Date.now(), s.id, connectionId).first();
            if (!saved) { close(); return; }
            send({ type: 'turn', id, text, final: true });
          }).catch(() => { send({ type: 'error', code: 'CONTEXT_SAVE' }); close(); });
          c.executionCtx.waitUntil(queue);
        } else send({ type: 'turn', id, text, final: false });
      }
      if (data.type === 'Termination') close();
      if (data.type === 'Error' || data.error) {
        send({ type: 'error', code: 'PROVIDER_REJECTED' }); close();
      }
    } catch { send({ type: 'error', code: 'PROVIDER_MESSAGE' }); close(); }
  });
  server.addEventListener('message', event => {
    if (closed) return;
    if (typeof event.data === 'string') {
      if (event.data.length > 256) { close(); return; }
      try {
        const command = JSON.parse(event.data);
        if (command.type === 'stop') { close(); return; }
        if (command.type === 'mute') { accepting = false; return; }
        if (command.type === 'unmute') { accepting = true; return; }
        if (command.type === 'flush' && Date.now() - lastControl > 750) {
          lastControl = Date.now(); upstream.send(JSON.stringify({ type: 'ForceEndpoint' }));
        }
      } catch { close(); }
      return;
    }
    if (!(event.data instanceof ArrayBuffer)) { close(); return; }
    const bytes = event.data.byteLength;
    lastAudioAt = Date.now();
    if (Date.now() - windowStart > 1000) { windowStart = Date.now(); windowBytes = 0; }
    totalBytes += bytes; windowBytes += bytes;
    if (bytes < 640 || bytes > 32000 || bytes % 2 || windowBytes > 96000 || totalBytes > 16000 * 2 * MAX_SESSION_MS / 1000 || Date.now() >= s.expires_at) { close(); return; }
    try { upstream.send(event.data); } catch { send({ type: 'error', code: 'AUDIO_FORWARD' }); close(); }
  });
  server.addEventListener('close', close);
  server.addEventListener('error', () => { send({ type: 'error', code: 'CLIENT_SOCKET' }); close(); });
  upstream.addEventListener('close', event => { send({ type: 'error', code: 'PROVIDER_CLOSED', closeCode: event.code }); close(); });
  upstream.addEventListener('error', () => { send({ type: 'error', code: 'PROVIDER_SOCKET' }); close(); });
  return new Response(null, { status: 101, webSocket: client });
});

liveRoutes.post('/:id/live/:sessionId/questions', async c => {
  const s = await session(c, true); enabled(c);
  const input = liveQuestionSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) throw new HTTPException(400);
  const { requestId, question } = input.data;
  const existing = await c.env.DB.prepare('SELECT * FROM live_answers WHERE id = ? AND session_id = ?').bind(requestId, s.id).first<Answer>();
  if (existing) {
    if (existing.question !== question) throw new HTTPException(409);
    if (existing.status === 'pending') throw new HTTPException(409);
    return c.json({ answer: publicAnswer(existing) });
  }
  const claimed = await c.env.DB.prepare('UPDATE live_sessions SET asking_id = ?, asking_until = ? WHERE id = ? AND asking_until < ? RETURNING id')
    .bind(requestId, Date.now() + 70000, s.id, Date.now()).first();
  if (!claimed) throw new HTTPException(409);
  try {
    // A concurrent retry can have finished between the first read and this lease.
    const cached = await c.env.DB.prepare('SELECT * FROM live_answers WHERE id = ? AND session_id = ?').bind(requestId, s.id).first<Answer>();
    if (cached) {
      if (cached.question !== question || cached.status === 'pending') throw new HTTPException(409);
      return c.json({ answer: publicAnswer(cached) });
    }
    const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM live_answers WHERE session_id = ?').bind(s.id).first<{ n: number }>();
    if ((count?.n ?? 0) >= 60) throw new HTTPException(429);
    await c.env.DB.prepare(`INSERT INTO live_answers(id, session_id, question, status, created_at) VALUES (?, ?, ?, 'pending', ?)`)
      .bind(requestId, s.id, question, Date.now()).run();
    const turns = (await c.env.DB.prepare('SELECT text FROM (SELECT rowid, text FROM live_turns WHERE session_id = ? ORDER BY rowid DESC LIMIT 800) ORDER BY rowid').bind(s.id).all<{ text: string }>()).results;
    const discussion = turns.map(t => t.text).join('\n').slice(-160000);
    const history = (await c.env.DB.prepare("SELECT question, answer FROM live_answers WHERE session_id = ? AND status = 'completed' ORDER BY created_at DESC LIMIT 6").bind(s.id).all()).results;
    const result = await answerLiveQuestion(c.env, question, discussion || '(No finalized discussion has been heard yet.)', JSON.stringify(history.reverse()));
    const answer = await c.env.DB.prepare(`UPDATE live_answers SET status = 'completed', answer = ?, language = ?, model = ? WHERE id = ? RETURNING *`)
      .bind(result.answer, result.language, result.model, requestId).first<Answer>();
    return c.json({ answer: publicAnswer(answer!) });
  } catch (error) {
    if (error instanceof HTTPException) throw error;
    await c.env.DB.prepare("UPDATE live_answers SET status = 'failed' WHERE id = ? AND session_id = ? AND status = 'pending'").bind(requestId, s.id).run();
    throw new HTTPException(503);
  } finally {
    await c.env.DB.prepare('UPDATE live_sessions SET asking_until = 0 WHERE id = ? AND asking_id = ?').bind(s.id, requestId).run();
  }
});
liveRoutes.post('/:id/live/:sessionId/answers/:answerId/speech', async c => {
  const s = await session(c); enabled(c);
  const answer = await c.env.DB.prepare("SELECT * FROM live_answers WHERE id = ? AND session_id = ? AND status = 'completed'")
    .bind(c.req.param('answerId'), s.id).first<Answer>();
  if (!answer?.answer) throw new HTTPException(404);
  if (answer.speech_key) {
    const cached = await c.env.RECORDINGS.get(answer.speech_key);
    if (cached) return new Response(cached.body, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } });
  }
  const speechLease = Date.now() + 60000;
  const claimed = await c.env.DB.prepare('UPDATE live_answers SET speech_until = ? WHERE id = ? AND speech_until < ? RETURNING id').bind(speechLease, answer.id, Date.now()).first();
  if (!claimed) throw new HTTPException(409);
  try {
    // Recheck after acquiring the lease to avoid synthesizing a just-cached reply twice.
    const latest = await c.env.DB.prepare('SELECT speech_key FROM live_answers WHERE id = ?').bind(answer.id).first<{ speech_key: string | null }>();
    if (!latest) throw new HTTPException(404);
    if (latest?.speech_key) {
      const cached = await c.env.RECORDINGS.get(latest.speech_key);
      if (cached) return new Response(cached.body, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } });
    }
    const audio = await speakLiveAnswer(c.env, answer.answer);
    const key = `meetings/${s.meeting_id}/live/${s.id}/${answer.id}-${speechLease}.mp3`;
    await c.env.RECORDINGS.put(key, audio, { httpMetadata: { contentType: 'audio/mpeg' } });
    const saved = await c.env.DB.prepare('UPDATE live_answers SET speech_key = ? WHERE id = ? AND speech_until = ? RETURNING id').bind(key, answer.id, speechLease).first();
    if (!saved) { await c.env.RECORDINGS.delete(key); throw new HTTPException(404); }
    return new Response(new Uint8Array(audio), { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } });
  } catch (error) { if (error instanceof HTTPException) throw error; throw new HTTPException(503); }
  finally { await c.env.DB.prepare('UPDATE live_answers SET speech_until = 0 WHERE id = ? AND speech_until = ?').bind(answer.id, speechLease).run(); }
});
