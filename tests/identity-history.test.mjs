import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const target = new URL(origin);
if (!['localhost', '127.0.0.1'].includes(target.hostname) || target.protocol !== 'http:') {
  throw new Error('Integration tests only run against local HTTP servers.');
}
// Each client stores a separate cookie jar, like independent devices.
class Device {
  cookie = '';
  ip = `test-${randomBytes(16).toString('hex')}`;
  async call(path, { method = 'GET', body, source = origin } = {}) {
    const response = await fetch(`${origin}/api${path}`, {
      method,
      headers: {
        Origin: source, 'Content-Type': 'application/json',
        'CF-Connecting-IP': this.ip,
        ...(this.cookie ? { Cookie: this.cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    return { status: response.status, headers: response.headers,
      data: response.status === 204 ? null : await response.json() };
  }
}

test('Access codes, persistent history and tenant isolation on local D1', async (t) => {
  const first = new Device();
  const second = new Device();
  const stranger = new Device();
  let code, userId, meetingId;
  const usersToClean = [];
  try {
    await t.test('anonymous and foreign-origin requests are rejected', async () => {
      assert.equal((await first.call('/meetings')).status, 401);
      assert.equal((await first.call('/access/codes', { method: 'POST', body: {}, source: 'https://foreign.example' })).status, 403);
      const missingOrigin = await fetch(`${origin}/api/access/codes`, { method: 'POST' });
      assert.equal(missingOrigin.status, 403);
    });
    await t.test('new code creates a session with safe cookies and no caching', async () => {
      const result = await first.call('/access/codes', { method: 'POST', body: {} });
      assert.equal(result.status, 201);
      code = result.data.accessCode;
      userId = result.data.user.id;
      usersToClean.push(userId);
      assert.match(code, /^[a-f0-9]{8}(-[a-f0-9]{8}){3}$/);
      assert.match(result.headers.get('set-cookie'), /HttpOnly/i);
      assert.match(result.headers.get('set-cookie'), /SameSite=Strict/i);
      assert.equal(result.headers.get('cache-control'), 'no-store');
      assert.equal((await first.call('/access/session')).data.user.id, userId);
      assert.equal((await first.call('/meetings')).data.meetings.length, 0);
    });
    await t.test('invalid input and oversized bodies cannot create meetings', async () => {
      for (const body of [{ title: '  ' }, { title: 'x'.repeat(121) }, { title: 'Title', user_id: 'other' }, { title: 'Title', status: 'completed' }]) {
        assert.equal((await first.call('/meetings', { method: 'POST', body })).status, 400);
      }
      assert.equal((await first.call('/meetings', { method: 'POST', body: { title: 'x'.repeat(17000) } })).status, 413);
      const malformed = await fetch(`${origin}/api/meetings`, { method: 'POST', headers: { Origin: origin, Cookie: first.cookie }, body: '{' });
      assert.equal(malformed.status, 400);
    });
    await t.test('draft creation and renaming persist', async () => {
      const created = await first.call('/meetings', { method: 'POST', body: { title: '  Integration meeting  ' } });
      assert.equal(created.status, 201);
      meetingId = created.data.meeting.id;
      assert.equal(created.data.meeting.status, 'draft');
      assert.equal(created.data.meeting.title, 'Integration meeting');
      const renamed = await first.call(`/meetings/${meetingId}`, { method: 'PATCH', body: { title: 'Updated meeting' } });
      assert.equal(renamed.status, 200);
      assert.equal(renamed.data.meeting.title, 'Updated meeting');
    });
    await t.test('same access code restores history on another device', async () => {
      const entered = await second.call('/access/session', { method: 'POST', body: { code: ` ${code.toUpperCase().replaceAll('-', ' ')} ` } });
      assert.equal(entered.status, 200);
      assert.equal(entered.data.user.id, userId);
      assert.equal((await second.call('/meetings')).data.meetings[0].id, meetingId);
      assert.equal((await second.call(`/meetings/${meetingId}`)).data.meeting.title, 'Updated meeting');
    });
    await t.test('other users cannot read, rename or delete the meeting', async () => {
      const other = await stranger.call('/access/codes', { method: 'POST', body: {} });
      assert.equal(other.status, 201);
      usersToClean.push(other.data.user.id);
      assert.equal((await stranger.call('/meetings')).data.meetings.length, 0);
      for (const method of ['GET', 'PATCH', 'DELETE']) {
        const result = await stranger.call(`/meetings/${meetingId}`, { method, ...(method === 'PATCH' ? { body: { title: 'Stolen' } } : {}) });
        assert.equal(result.status, 404);
      }
      assert.equal((await first.call(`/meetings/${meetingId}`)).data.meeting.title, 'Updated meeting');
    });
    await t.test('keyset pagination has no duplicates and validates cursors', async () => {
      for (let n = 0; n < 21; n++) {
        assert.equal((await first.call('/meetings', { method: 'POST', body: { title: `Page meeting ${n}` } })).status, 201);
      }
      const page1 = (await first.call('/meetings')).data;
      const page2 = (await first.call(`/meetings?cursor=${encodeURIComponent(page1.nextCursor)}`)).data;
      assert.equal(page1.meetings.length, 20);
      assert.equal(page2.meetings.length, 2);
      assert.equal(page2.nextCursor, null);
      assert.equal(new Set([...page1.meetings, ...page2.meetings].map((row) => row.id)).size, 22);
      assert.equal((await first.call('/meetings?cursor=malformed')).status, 400);
    });
    await t.test('deletion is persisted across devices', async () => {
      assert.equal((await first.call(`/meetings/${meetingId}`, { method: 'DELETE' })).status, 204);
      assert.equal((await second.call(`/meetings/${meetingId}`)).status, 404);
    });
    await t.test('logout revokes server session, other devices remain signed in', async () => {
      const staleCookie = first.cookie;
      assert.equal((await first.call('/access/session', { method: 'DELETE' })).status, 204);
      first.cookie = staleCookie;
      assert.equal((await first.call('/meetings')).status, 401);
      assert.equal((await second.call('/meetings')).status, 200);
      assert.equal((await first.call('/access/session', { method: 'POST', body: { code } })).status, 200);
    });
    await t.test('expired sessions are rejected and secrets are stored as digests', async () => {
      const token = second.cookie.split('=')[1];
      const hash = createHash('sha256').update(token).digest('hex');
      // Only this test session is expired; never touch other development users.
      execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'meeting-assistant', '--local', '--command',
        `UPDATE sessions SET expires_at = 0 WHERE token_hash = '${hash}'`], { stdio: 'pipe' });
      assert.equal((await second.call('/meetings')).status, 401);
      const snapshot = execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'meeting-assistant', '--local', '--json', '--command',
        `SELECT access_code_hash FROM users WHERE id = '${userId}'`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const stored = JSON.parse(snapshot)[0].results[0].access_code_hash;
      assert.equal(stored === createHash('sha256').update(code.replaceAll('-', '')).digest('hex'), true);
      assert.equal(stored.includes(code), false);
    });
    await t.test('invalid code attempts are throttled with a retry hint', async () => {
      const attacker = new Device();
      for (let n = 0; n < 20; n++) {
        assert.equal((await attacker.call('/access/session', { method: 'POST', body: { code: '0'.repeat(32) } })).status, 401);
      }
      const result = await attacker.call('/access/session', { method: 'POST', body: { code: '0'.repeat(32) } });
      assert.equal(result.status, 429);
      assert.ok(Number(result.headers.get('retry-after')) > 0);
    });
  } finally {
    // Clean up only users generated by this run; their meetings and sessions cascade.
    for (const id of usersToClean) {
      execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'meeting-assistant', '--local', '--command',
        `DELETE FROM users WHERE id = '${id}'`], { stdio: 'pipe' });
    }
  }
});
