import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  saveEdit,
  readNote,
  readJob,
  publishTranslation,
  failTranslation,
  overlayNotes,
  presentNote,
} from "../src/server/services/note-store.ts";
function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(
    `PRAGMA foreign_keys=ON; CREATE TABLE meetings(id TEXT PRIMARY KEY, updated_at TEXT); INSERT INTO meetings VALUES ('meeting','now');`,
  );
  sqlite.exec(
    readFileSync(
      new URL("../migrations/0004_note_editing.sql", import.meta.url),
      "utf8",
    ),
  );
  const content = {
    zh: { text: "原文", owner: null, deadline: null },
    en: { text: "Original", owner: null, deadline: null },
  };
  sqlite
    .prepare(
      `INSERT INTO note_items(meeting_id,id,category,position,content_json,evidence_json,updated_at) VALUES('meeting','actions-0','actions',0,?,'[1]','now')`,
    )
    .run(JSON.stringify(content));
  const db = {
    prepare(sql) {
      return {
        sql,
        args: [],
        bind(...args) {
          this.args = args;
          return this;
        },
        async first() {
          return sqlite.prepare(sql).get(...this.args) ?? null;
        },
      };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((s) =>
          sqlite.prepare(s.sql).run(...s.args),
        );
        sqlite.exec("COMMIT");
        return results;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const input = (version, language, text, requestId = crypto.randomUUID()) => ({
    requestId,
    expectedVersion: version,
    language,
    content: { text, owner: null, deadline: null },
  });
  return { db, sqlite, input };
}
test("source is saved atomically; repeated requests create one job and one edit revision", async () => {
  const { db, sqlite, input } = setup(),
    edit = input(0, "zh", "人工修改");
  assert.equal(
    (await saveEdit(db, "meeting", "actions-0", edit)).accepted,
    true,
  );
  assert.equal(
    (await saveEdit(db, "meeting", "actions-0", edit)).accepted,
    true,
  );
  const row = await readNote(db, "meeting", "actions-0");
  assert.equal(row.version, 1);
  assert.equal(row.sync_status, "pending");
  assert.equal(JSON.parse(row.content_json).zh.text, "人工修改");
  assert.equal(JSON.parse(row.content_json).en.text, "Original");
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS n FROM note_sync_jobs").get().n,
    1,
  );
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS n FROM note_revisions").get().n,
    1,
  );
});
test("concurrent devices sharing a base version cannot overwrite one another", async () => {
  const { db, input } = setup();
  const results = await Promise.all([
    saveEdit(db, "meeting", "actions-0", input(0, "zh", "甲")),
    saveEdit(db, "meeting", "actions-0", input(0, "en", "B")),
  ]);
  assert.equal(results.filter((r) => r.accepted).length, 1);
  assert.equal((await readNote(db, "meeting", "actions-0")).version, 1);
});
test("old translation cannot replace a newer manual edit in either language", async () => {
  const { db, input, sqlite } = setup();
  const old = await saveEdit(
    db,
    "meeting",
    "actions-0",
    input(0, "zh", "第一次修改"),
  );
  const recent = await saveEdit(
    db,
    "meeting",
    "actions-0",
    input(1, "en", "Latest human edit"),
  );
  await publishTranslation(
    db,
    old.job,
    { text: "Stale translation", owner: null, deadline: null },
    {},
  );
  let row = await readNote(db, "meeting", "actions-0");
  assert.equal(JSON.parse(row.content_json).en.text, "Latest human edit");
  assert.equal(row.version, 2);
  assert.equal(row.sync_status, "pending");
  assert.equal((await readJob(db, old.job.id)).status, "superseded");
  await publishTranslation(
    db,
    recent.job,
    { text: "最新人工修改", owner: null, deadline: null },
    {},
  );
  row = await readNote(db, "meeting", "actions-0");
  assert.equal(row.version, 3);
  assert.equal(row.sync_status, "synced");
  assert.equal(JSON.parse(row.content_json).zh.text, "最新人工修改");
  assert.equal(
    sqlite
      .prepare("SELECT COUNT(*) n FROM note_revisions WHERE event='translated'")
      .get().n,
    1,
  );
  // Even a response delivered twice is harmless.
  await publishTranslation(
    db,
    recent.job,
    { text: "最新人工修改", owner: null, deadline: null },
    {},
  );
  assert.equal((await readNote(db, "meeting", "actions-0")).version, 3);
});
test("failed translation preserves human content; stale failure cannot fail the new run", async () => {
  const { db, input } = setup();
  const old = await saveEdit(
    db,
    "meeting",
    "actions-0",
    input(0, "zh", "保留"),
  );
  await failTranslation(db, old.job, "TRANSLATION_FAILED");
  let row = await readNote(db, "meeting", "actions-0");
  assert.equal(row.sync_status, "failed");
  assert.equal(JSON.parse(row.content_json).zh.text, "保留");
  await saveEdit(db, "meeting", "actions-0", input(1, "zh", "新修改"));
  await failTranslation(db, old.job, "TRANSLATION_FAILED");
  row = await readNote(db, "meeting", "actions-0");
  assert.equal(row.sync_status, "pending");
  assert.equal(row.version, 2);
});
test("idempotency key cannot be reused for a different payload or item", async () => {
  const { db, input } = setup();
  const edit = input(0, "zh", "一");
  await saveEdit(db, "meeting", "actions-0", edit);
  assert.equal(
    (
      await saveEdit(db, "meeting", "actions-0", {
        ...edit,
        content: { ...edit.content, text: "二" },
      })
    ).accepted,
    false,
  );
  assert.equal(
    (await saveEdit(db, "meeting", "summary-0", edit)).accepted,
    false,
  );
});
test("published translation increments version and rejects an editor opened on the old target", async () => {
  const { db, input } = setup();
  const edit = await saveEdit(
    db,
    "meeting",
    "actions-0",
    input(0, "zh", "新的"),
  );
  await publishTranslation(
    db,
    edit.job,
    { text: "New", owner: null, deadline: null },
    {},
  );
  assert.equal(
    (
      await saveEdit(
        db,
        "meeting",
        "actions-0",
        input(1, "en", "Outdated editor"),
      )
    ).accepted,
    false,
  );
});

test("nullable owner and deadline stay valid while only one language has changed", async () => {
  const { db, input } = setup();
  const original = {
    summary: { zh: "摘要", en: "Summary" },
    topics: [],
    decisions: [],
    actions: [
      {
        text: { zh: "原文", en: "Original" },
        owner: null,
        deadline: null,
        evidence: [1],
      },
    ],
    openQuestions: [],
  };
  await saveEdit(db, "meeting", "actions-0", {
    ...input(0, "zh", "原文"),
    content: { text: "原文", owner: "B", deadline: "下周" },
  });
  let item = presentNote(await readNote(db, "meeting", "actions-0"));
  let projected = overlayNotes(original, [item]);
  assert.equal(projected.actions[0].owner, null);
  assert.equal(projected.actions[0].deadline, null);
  assert.equal(item.content.zh.owner, "B");
  assert.equal(item.content.en.owner, null);
  const job = await readJob(
    db,
    (await readNote(db, "meeting", "actions-0")).active_job_id,
  );
  await publishTranslation(
    db,
    job,
    { text: "Original", owner: "B", deadline: "Next week" },
    {},
  );
  item = presentNote(await readNote(db, "meeting", "actions-0"));
  projected = overlayNotes(original, [item]);
  assert.deepEqual(projected.actions[0].owner, { zh: "B", en: "B" });
  await saveEdit(db, "meeting", "actions-0", input(2, "en", "Original"));
  item = presentNote(await readNote(db, "meeting", "actions-0"));
  projected = overlayNotes(original, [item]);
  assert.equal(projected.actions[0].owner, null);
  assert.equal(item.content.en.owner, null);
  assert.equal(item.content.zh.owner, "B");
});
