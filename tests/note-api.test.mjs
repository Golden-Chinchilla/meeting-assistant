import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
const origin = process.env.TEST_ORIGIN ?? "http://127.0.0.1:5173";
if (
  !["localhost", "127.0.0.1"].includes(new URL(origin).hostname) ||
  new URL(origin).protocol !== "http:"
)
  throw Error("Local-only test");
function localSql(sql) {
  return execFileSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "meeting-assistant",
      "--local",
      "--command",
      sql,
    ],
    { encoding: "utf8", stdio: "pipe" },
  );
}
class Client {
  cookie = "";
  ip = `note-${crypto.randomUUID()}`;
  async call(path, method = "GET", body, extra = {}) {
    const r = await fetch(origin + "/api" + path, {
      method,
      headers: {
        Origin: origin,
        Cookie: this.cookie,
        "CF-Connecting-IP": this.ip,
        "Content-Type": "application/json",
        ...extra,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.headers.get("set-cookie"))
      this.cookie = r.headers.get("set-cookie").split(";")[0];
    return { status: r.status, data: r.status === 204 ? null : await r.json() };
  }
}
test("note edits through real Hono, local D1 and local Workflows (AI disabled)", async (t) => {
  const owner = new Client(),
    device = new Client(),
    stranger = new Client(),
    users = [];
  try {
    const access = await owner.call("/access/codes", "POST", {});
    assert.equal(access.status, 201);
    users.push(access.data.user.id);
    const other = await stranger.call("/access/codes", "POST", {});
    assert.equal(other.status, 201);
    users.push(other.data.user.id);
    await device.call("/access/session", "POST", {
      code: access.data.accessCode,
    });
    const created = await owner.call("/meetings", "POST", {
      title: "Note API test",
    });
    assert.equal(created.status, 201);
    const id = created.data.meeting.id;
    assert.match(id, /^[a-f0-9-]{36}$/);
    const content = JSON.stringify({
      zh: { text: "原始", owner: null, deadline: null },
      en: { text: "Original", owner: null, deadline: null },
    });
    localSql(
      `UPDATE meetings SET status='completed' WHERE id='${id}'; INSERT INTO note_documents VALUES('${id}','local-test-only','now'); INSERT INTO note_items(meeting_id,id,category,position,content_json,evidence_json,updated_at) VALUES('${id}','summary-0','summary',0,'${content}','[]','now'); INSERT INTO note_revisions SELECT '${id}:summary-0:initial',meeting_id,id,0,'generated',NULL,content_json,'now' FROM note_items WHERE meeting_id='${id}';`,
    );
    const path = `/meetings/${id}/notes/summary-0`,
      edit = {
        requestId: crypto.randomUUID(),
        expectedVersion: 0,
        language: "zh",
        content: { text: "人工修改，不丢失。", owner: null, deadline: null },
      };
    await t.test(
      "completed processing remains idempotent with local paid AI disabled",
      async () => {
        const result = await owner.call(`/meetings/${id}/process`, "POST", {});
        assert.equal(result.status, 200);
        assert.deepEqual(result.data, { started: false });
      },
    );
    await t.test("ownership, origin and payload are enforced", async () => {
      assert.equal((await stranger.call(path, "PATCH", edit)).status, 404);
      assert.equal((await stranger.call(path + "/history")).status, 404);
      assert.equal(
        (
          await owner.call(path, "PATCH", edit, {
            Origin: "https://foreign.example",
          })
        ).status,
        403,
      );
      assert.equal(
        (await owner.call(path, "PATCH", { ...edit, language: "fr" })).status,
        400,
      );
      assert.equal(
        (
          await owner.call(path, "PATCH", {
            ...edit,
            content: { ...edit.content, owner: "invented" },
          })
        ).status,
        400,
      );
    });
    await t.test(
      "save persists source and retains old target before translation",
      async () => {
        const result = await owner.call(path, "PATCH", edit);
        assert.equal(result.status, 202);
        assert.equal(result.data.item.version, 1);
        assert.equal(result.data.item.content.zh.text, edit.content.text);
        assert.equal(result.data.item.content.en.text, "Original");
      },
    );
    await t.test(
      "repeated HTTP request is idempotent; another device sees a conflict",
      async () => {
        assert.equal((await owner.call(path, "PATCH", edit)).status, 202);
        const conflict = await device.call(
          path,
          "PATCH",
          {
            ...edit,
            requestId: crypto.randomUUID(),
            language: "en",
            content: { ...edit.content, text: "Other device" },
          },
          { "Accept-Language": "en-US" },
        );
        assert.equal(conflict.status, 409);
        assert.match(conflict.data.error.message, /newer version/);
        assert.doesNotMatch(conflict.data.error.message, /[\u4e00-\u9fff]/);
        assert.equal(
          (
            await owner.call(path, "PATCH", {
              ...edit,
              content: { ...edit.content, text: "Different payload" },
            })
          ).status,
          409,
        );
      },
    );
    await t.test(
      "disabled local provider fails honestly without losing saved edits",
      async () => {
        let item;
        for (let attempt = 0; attempt < 30; attempt++) {
          const result = await owner.call(path, "PATCH", edit);
          item = result.data.item;
          if (item.syncStatus === "failed") break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        assert.equal(
          item.syncStatus,
          "failed",
          "Keep ALLOW_LOCAL_TRANSLATION=false for automatic API tests",
        );
        assert.equal(item.errorCode, "LOCAL_AI_DISABLED");
        assert.equal(item.content.zh.text, edit.content.text);
      },
    );
    await t.test(
      "same-code device reads preserved original and edit history; pagination validates cursors",
      async () => {
        const result = await device.call(path + "/history");
        assert.equal(result.status, 200);
        assert.equal(result.data.revisions.length, 2);
        assert.equal(result.data.revisions[0].event, "edit");
        assert.equal(
          result.data.revisions[0].content.zh.text,
          edit.content.text,
        );
        assert.equal(result.data.revisions[1].event, "generated");
        assert.equal(
          (await owner.call(path + "/history?cursor=invalid")).status,
          400,
        );
      },
    );
    await t.test(
      "retry is idempotent and still preserves the source after provider failure",
      async () => {
        const retry = { requestId: crypto.randomUUID(), expectedVersion: 1 };
        const result = await owner.call(path + "/retry", "POST", retry);
        assert.equal(result.status, 202);
        assert.equal(result.data.item.version, 2);
        assert.equal(
          (await owner.call(path + "/retry", "POST", retry)).status,
          202,
        );
        // Let the local run finish before cleaning its test-only database rows.
        for (let i = 0; i < 30; i++) {
          const r = await owner.call(path + "/retry", "POST", retry);
          if (r.data.item.syncStatus === "failed") break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        const history = await owner.call(path + "/history");
        assert.equal(history.data.revisions.length, 3);
      },
    );
  } finally {
    for (const id of users) {
      assert.match(id, /^[a-f0-9-]{36}$/);
      localSql(`DELETE FROM users WHERE id='${id}'`);
    }
  }
});
