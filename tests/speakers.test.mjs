import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const origin = process.env.TEST_ORIGIN ?? "http://127.0.0.1:5173";
if (new URL(origin).protocol !== "http:" || !["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw Error("Local-only test");
const wrangler = (...args) => execFileSync("pnpm", ["exec", "wrangler", ...args], { stdio: "pipe", encoding: "utf8" });
const sql = query => wrangler("d1", "execute", "meeting-assistant", "--local", "--command", query);
class Client {
  cookie = "";
  ip = `speakers-${crypto.randomUUID()}`;
  async call(path, method = "GET", body, extra = {}) {
    const response = await fetch(`${origin}/api${path}`, { method,
      headers: { Origin: origin, Cookie: this.cookie, "Content-Type": "application/json", "CF-Connecting-IP": this.ip, ...extra },
      body: body === undefined ? undefined : JSON.stringify(body) });
    if (response.headers.get("set-cookie")) this.cookie = response.headers.get("set-cookie").split(";")[0];
    return { status: response.status, data: await response.json() };
  }
}
test("meeting speaker aliases persist across sessions without rewriting the transcript", async t => {
  const owner = new Client(), device = new Client(), stranger = new Client(), users = [];
  const dir = mkdtempSync(join(tmpdir(), "meeting-speakers-"));
  const key = `speaker-tests/${crypto.randomUUID()}.json`;
  try {
    const access = await owner.call("/access/codes", "POST", {});
    assert.equal(access.status, 201); users.push(access.data.user.id);
    const other = await stranger.call("/access/codes", "POST", {}); users.push(other.data.user.id);
    await device.call("/access/session", "POST", { code: access.data.accessCode });
    const id = (await owner.call("/meetings", "POST", { title: "Speaker test" })).data.meeting.id;
    assert.match(id, /^[a-f0-9-]{36}$/);
    const emptyId = (await owner.call("/meetings", "POST", { title: "No transcript" })).data.meeting.id;
    const transcript = { durationSeconds: 202, language: "zh", model: "static-test-fixture",
      segments: Array.from({ length: 101 }, (_, i) => ({ id: i, speaker: i === 100 ? "B" : "A", start: i * 2000, end: i * 2000 + 1000, text: "静态验收原话" })) };
    writeFileSync(join(dir, "transcript.json"), JSON.stringify(transcript));
    wrangler("r2", "object", "put", `meeting-assistant-recordings/${key}`, "--local", "--file", join(dir, "transcript.json"));
    sql(`INSERT INTO meeting_processing(meeting_id,workflow_id,transcript_key,started_at) VALUES('${id}','test','${key}','now')`);
    const path = `/meetings/${id}/speakers`;
    await t.test("lists speakers beyond the first transcript page and validates ownership", async () => {
      assert.deepEqual((await owner.call(path)).data.speakers, [
        { speaker: "A", name: null, version: 0 }, { speaker: "B", name: null, version: 0 }]);
      assert.equal((await stranger.call(path)).status, 404);
      assert.equal((await stranger.call(path + "/A", "PATCH", { name: "x", expectedVersion: 0 })).status, 404);
      assert.equal((await new Client().call(path)).status, 401);
      assert.deepEqual((await owner.call(`/meetings/${emptyId}/speakers`)).data.speakers, []);
      assert.equal((await owner.call(`/meetings/${emptyId}/speakers/A`, "PATCH", { name: "x", expectedVersion: 0 })).status, 404);
    });
    await t.test("rejects unknown IDs, invalid names, and foreign-origin writes", async () => {
      assert.equal((await owner.call(path + "/Z", "PATCH", { name: "x", expectedVersion: 0 })).status, 404);
      assert.equal((await owner.call(path + "/A", "PATCH", { name: "x".repeat(81), expectedVersion: 0 })).status, 400);
      assert.equal((await owner.call(path + "/A", "PATCH", { name: "x", expectedVersion: -1 })).status, 400);
      assert.equal((await owner.call(path + "/A", "PATCH", { name: "x", expectedVersion: 0 }, { Origin: "https://foreign.example" })).status, 403);
    });
    await t.test("rename survives a second session, conflicts are rejected, clear restores the original label", async () => {
      const saved = await owner.call(path + "/A", "PATCH", { name: "  小李  ", expectedVersion: 0 });
      assert.equal(saved.status, 200); assert.equal(saved.data.name, "小李"); assert.equal(saved.data.version, 1);
      assert.equal((await device.call(path)).data.speakers[0].name, "小李");
      assert.equal((await device.call(path + "/A", "PATCH", { name: "旧页面", expectedVersion: 0 })).status, 409);
      const changed = await device.call(path + "/A", "PATCH", { name: "Alice", expectedVersion: 1 });
      assert.equal(changed.data.version, 2); assert.equal(changed.data.name, "Alice");
      const cleared = await owner.call(path + "/A", "PATCH", { name: "   ", expectedVersion: 2 });
      assert.equal(cleared.data.name, null); assert.equal(cleared.data.version, 3);
      assert.equal((await owner.call(path + "/A", "PATCH", { name: "stale", expectedVersion: 1 })).status, 409);
      const page = await owner.call(`/meetings/${id}/transcript`);
      assert.equal(page.data.segments[0].speaker, "A"); assert.equal(page.data.segments[0].text, "静态验收原话");
      assert.equal((await owner.call(`/meetings/${emptyId}/speakers`)).data.speakers.length, 0);
    });
  } finally {
    for (const id of users) { assert.match(id, /^[a-f0-9-]{36}$/); sql(`DELETE FROM users WHERE id='${id}'`); }
    wrangler("r2", "object", "delete", `meeting-assistant-recordings/${key}`, "--local");
    rmSync(dir, { recursive: true, force: true });
  }
});
