import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { WebSocket } from 'ws';
import { liveQuestionSchema, wakeQuestion } from '../src/shared/live.ts';

test('wake phrases require the start of a final utterance and preserve the question language', () => {
  assert.equal(wakeQuestion('你好，小会，刚才决定了什么？'), '刚才决定了什么？');
  assert.equal(wakeQuestion('你好，会议助手，请概括一下'), '请概括一下');
  assert.equal(wakeQuestion('你好，小慧，请总结目前还有什么问题没有解决？'), '请总结目前还有什么问题没有解决？');
  assert.equal(wakeQuestion('Hey Meeting, what remains unresolved?'), 'what remains unresolved?');
  assert.equal(wakeQuestion('你好小会'), '');
  assert.equal(wakeQuestion('小会小会，帮我概括一下'), '帮我概括一下');
  assert.equal(wakeQuestion('我们提到过 Hey Meeting 这个名字'), null);
  assert.equal(wakeQuestion('你好小会议室今天很热'), null);
  assert.equal(liveQuestionSchema.safeParse({ requestId: crypto.randomUUID(), question: ' ' }).success, false);
  assert.equal(liveQuestionSchema.safeParse({ requestId: crypto.randomUUID(), question: 'x'.repeat(1201) }).success, false);
});

test('PCM tap maintains timing across render blocks, clips and downmixes to mono', () => {
  for (const rate of [16000, 44100, 48000]) {
    let Processor;
    const frames = [];
    const scope = { sampleRate: rate, Int16Array, Math,
      AudioWorkletProcessor: class { port = { postMessage: bytes => frames.push(new Int16Array(bytes)) }; },
      registerProcessor: (_name, processor) => { Processor = processor; } };
    vm.runInNewContext(readFileSync(new URL('../src/web/audio/pcm-worklet.js', import.meta.url), 'utf8'), scope);
    const processor = new Processor();
    for (let offset = 0; offset < rate; offset += 128) {
      const n = Math.min(128, rate - offset);
      processor.process([[new Float32Array(n).fill(2), new Float32Array(n).fill(0)]]);
    }
    assert.equal(frames.length, 10, `${rate}: exactly ten 100ms frames`);
    assert.ok(frames.every(frame => frame.length === 1600 && frame.every(v => v === 32767)));
  }
});

const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:5173';
if (new URL(origin).protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) throw Error('Local-only test');
class Client {
  cookie = ''; ip = `live-${crypto.randomUUID()}`;
  async call(path, method = 'GET', body, extra = {}) {
    const r = await fetch(`${origin}/api${path}`, { method, headers: {
      Origin: origin, Cookie: this.cookie, 'CF-Connecting-IP': this.ip, 'Content-Type': 'application/json', ...extra,
    }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.headers.get('set-cookie')) this.cookie = r.headers.get('set-cookie').split(';')[0];
    return { status: r.status, data: await r.json() };
  }
}
function sql(command) { execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'meeting-assistant', '--local', '--command', command], { stdio: 'pipe' }); }
async function rejectedSocket(path, cookie, requestOrigin) {
  return await new Promise((resolve, reject) => {
    const socket = new WebSocket(`${origin.replace('http:', 'ws:')}/api${path}`, { headers: { Cookie: cookie, Origin: requestOrigin } });
    socket.on('unexpected-response', (_request, response) => { response.resume(); resolve(response.statusCode); });
    socket.on('open', () => { socket.close(); reject(Error('Unexpected paid socket')); });
    // Vite's upgrade handler closes rejected upgrades without an HTTP body.
    socket.on('error', error => error.code === 'ECONNRESET' ? resolve(0) : reject(error));
  });
}
test('live API isolates meetings and persists suggestions separately, with paid calls disabled', async t => {
  const owner = new Client(), stranger = new Client(), users = [];
  try {
    const a = await owner.call('/access/codes', 'POST', {}); users.push(a.data.user.id);
    const b = await stranger.call('/access/codes', 'POST', {}); users.push(b.data.user.id);
    const meeting = (await owner.call('/meetings', 'POST', { title: 'Live assistant local test' })).data.meeting.id;
    const other = (await owner.call('/meetings', 'POST', { title: 'Other meeting' })).data.meeting.id;
    const base = `/meetings/${meeting}/live`, id = crypto.randomUUID(), answerId = crypto.randomUUID();
    const state = await owner.call(base);
    assert.equal(state.status, 200);
    assert.equal(state.data.enabled, false, 'Disable ALLOW_LOCAL_LIVE_ASSISTANT for ordinary tests');
    assert.deepEqual(state.data.turns, []);
    await t.test('requires authentication, ownership, and origin for upgrades and writes', async () => {
      assert.equal((await new Client().call(base)).status, 401);
      assert.equal((await stranger.call(base)).status, 404);
      assert.equal((await stranger.call(base, 'POST', {})).status, 404);
      assert.equal((await owner.call(base, 'POST', {}, { Origin: 'https://foreign.example' })).status, 403);
      assert.equal((await owner.call(`${base}/${id}/socket`, 'GET', undefined, { Origin: 'https://foreign.example' })).status, 403);
      assert.ok([0, 403].includes(await rejectedSocket(`${base}/${id}/socket`, owner.cookie, 'https://foreign.example')));
      assert.ok([0, 401].includes(await rejectedSocket(`${base}/${id}/socket`, '', origin)));
    });
    sql(`INSERT INTO live_sessions(id,meeting_id,created_at,expires_at) VALUES('${id}','${meeting}',${Date.now()},${Date.now()+3600000});
      INSERT INTO live_turns(session_id,id,text,created_at) VALUES('${id}','turn-1','This is a proposal, not a decision.',${Date.now()});
      INSERT INTO live_answers(id,session_id,question,answer,language,status,created_at) VALUES('${answerId}','${id}','What is agreed?','No agreement is recorded.','en','completed',${Date.now()})`);
    await t.test('returns durable context and labeled AI answers without changing notes or transcript', async () => {
      const saved = (await owner.call(base)).data;
      assert.equal(saved.turns[0].text, 'This is a proposal, not a decision.');
      assert.equal(saved.answers[0].answer, 'No agreement is recorded.');
      assert.equal(saved.session.active, true);
      const device = new Client(); await device.call('/access/session', 'POST', { code: a.data.accessCode });
      assert.equal((await device.call(base)).data.answers[0].id, answerId);
      assert.equal((await owner.call(`/meetings/${meeting}`)).data.meeting.status, 'draft');
      assert.equal((await owner.call(`/meetings/${other}/live/${id}/end`, 'POST', {})).status, 404);
    });
    await t.test('never opens paid services with the local gate off', async () => {
      assert.equal((await owner.call(base, 'POST', {})).status, 503);
      assert.equal((await owner.call(`${base}/${id}/questions`, 'POST', { requestId: crypto.randomUUID(), question: 'hello' })).status, 503);
      assert.equal((await owner.call(`${base}/${id}/answers/${answerId}/speech`, 'POST', {})).status, 503);
      assert.ok([0, 503].includes(await rejectedSocket(`${base}/${id}/socket`, owner.cookie, origin)));
    });
    await t.test('ending a session is idempotent and retains its saved discussion and suggestions', async () => {
      assert.equal((await stranger.call(`${base}/${id}/end`, 'POST', {})).status, 404);
      assert.equal((await owner.call(`${base}/${id}/end`, 'POST', {})).status, 200);
      assert.equal((await owner.call(`${base}/${id}/end`, 'POST', {})).status, 200);
      const ended = (await owner.call(base)).data;
      assert.equal(ended.session.active, false); assert.equal(ended.answers.length, 1);
    });
    await t.test('a later session keeps previous suggestions visible and stale requests become failed', async () => {
      const next = crypto.randomUUID(), stale = crypto.randomUUID();
      sql(`INSERT INTO live_sessions(id,meeting_id,created_at,expires_at) VALUES('${next}','${meeting}',${Date.now()+1},${Date.now()+3600000});
        INSERT INTO live_answers(id,session_id,question,status,created_at) VALUES('${stale}','${next}','Interrupted question','pending',${Date.now()-80000})`);
      const state = (await owner.call(base)).data;
      assert.equal(state.session.id, next);
      assert.equal(state.answers.find(a => a.id === answerId).sessionId, id);
      assert.equal(state.answers.find(a => a.id === stale).status, 'failed');
      assert.equal(state.turns.length, 0);
    });
    await t.test('late cleanup cannot end a session now owned by another browser operation', async () => {
      const guarded = crypto.randomUUID(), oldClient = crypto.randomUUID(), newClient = crypto.randomUUID();
      sql(`INSERT INTO live_sessions(id,meeting_id,created_at,expires_at,client_id) VALUES('${guarded}','${meeting}',${Date.now()+2},${Date.now()+3600000},'${newClient}')`);
      const path = `${base}/${guarded}/end`;
      assert.equal((await owner.call(path, 'POST', { clientId: oldClient })).status, 409);
      assert.equal((await owner.call(path, 'POST', {})).status, 409);
      assert.equal((await owner.call(path, 'POST', { clientId: 'invalid' })).status, 400);
      assert.equal((await owner.call(base)).data.session.active, true);
      assert.equal((await owner.call(path, 'POST', { clientId: newClient })).status, 200);
      assert.equal((await owner.call(path, 'POST', { clientId: newClient })).status, 200);
      assert.equal((await owner.call(base)).data.session.active, false);
    });
  } finally { for (const user of users) sql(`DELETE FROM users WHERE id='${user}'`); }
});
