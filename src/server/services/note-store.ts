import type { Env } from "../env";
import type { Notes } from "../../shared/processing";
import type {
  EditableNote,
  NoteContent,
  NoteWrite,
  NoteLanguage,
} from "../../shared/notes";
export interface NoteRow {
  meeting_id: string;
  id: string;
  category: EditableNote["category"];
  position: number;
  content_json: string;
  evidence_json: string;
  version: number;
  origin: "ai" | "human";
  source_language: NoteLanguage | null;
  sync_status: EditableNote["syncStatus"];
  active_job_id: string | null;
  error_code: string | null;
  updated_at: string;
}
export interface NoteJob {
  id: string;
  meeting_id: string;
  item_id: string;
  version: number;
  source_language: NoteLanguage;
  source_json: string;
  status: string;
  result_json: string | null;
  error_code: string | null;
}
export function presentNote(row: NoteRow): EditableNote {
  return {
    id: row.id,
    category: row.category,
    position: row.position,
    content: JSON.parse(row.content_json),
    evidence: JSON.parse(row.evidence_json),
    version: row.version,
    origin: row.origin,
    sourceLanguage: row.source_language,
    syncStatus: row.sync_status,
    errorCode: row.error_code,
    updatedAt: row.updated_at,
  };
}
export const readNote = (db: D1Database, meetingId: string, itemId: string) =>
  db
    .prepare("SELECT * FROM note_items WHERE meeting_id = ? AND id = ?")
    .bind(meetingId, itemId)
    .first<NoteRow>();
export const readJob = (db: D1Database, id: string) =>
  db
    .prepare("SELECT * FROM note_sync_jobs WHERE id = ?")
    .bind(id)
    .first<NoteJob>();
export async function ensureNotes(
  env: Env,
  meetingId: string,
  key: string,
  notes: Notes,
) {
  if (
    await env.DB.prepare(
      "SELECT meeting_id FROM note_documents WHERE meeting_id = ?",
    )
      .bind(meetingId)
      .first()
  )
    return;
  const now = new Date().toISOString();
  const items = [
    {
      id: "summary-0",
      category: "summary",
      position: 0,
      content: {
        zh: { text: notes.summary.zh, owner: null, deadline: null },
        en: { text: notes.summary.en, owner: null, deadline: null },
      },
      evidence: [],
    },
    ...(["topics", "decisions", "actions", "openQuestions"] as const).flatMap(
      (category) =>
        notes[category].map((item, position) => ({
          id: `${category}-${position}`,
          category,
          position,
          content: {
            zh: {
              text: item.text.zh,
              owner: item.owner?.zh ?? null,
              deadline: item.deadline?.zh ?? null,
            },
            en: {
              text: item.text.en,
              owner: item.owner?.en ?? null,
              deadline: item.deadline?.en ?? null,
            },
          },
          evidence: item.evidence,
        })),
    ),
  ];
  // One atomic batch, chunked JSON avoids D1 query and parameter-count limits.
  const writes: D1PreparedStatement[] = [];
  for (let offset = 0; offset < items.length; offset += 20) {
    writes.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO note_items (meeting_id, id, category, position, content_json, evidence_json, updated_at)
      SELECT ?, json_extract(value, '$.id'), json_extract(value, '$.category'), json_extract(value, '$.position'),
      json_extract(value, '$.content'), json_extract(value, '$.evidence'), ? FROM json_each(?)`,
      ).bind(meetingId, now, JSON.stringify(items.slice(offset, offset + 20))),
    );
  }
  writes.push(
    env.DB.prepare(
      "INSERT OR IGNORE INTO note_revisions SELECT meeting_id || ':' || id || ':initial', meeting_id, id, 0, 'generated', NULL, content_json, ? FROM note_items WHERE meeting_id = ? AND version = 0",
    ).bind(now, meetingId),
  );
  writes.push(
    env.DB.prepare(
      "INSERT OR IGNORE INTO note_documents VALUES (?, ?, ?)",
    ).bind(meetingId, key, now),
  );
  await env.DB.batch(writes);
}
export async function listNotes(db: D1Database, meetingId: string) {
  const rows = await db
    .prepare(
      "SELECT * FROM note_items WHERE meeting_id = ? ORDER BY category, position",
    )
    .bind(meetingId)
    .all<NoteRow>();
  return rows.results.map(presentNote);
}
export function overlayNotes(original: Notes, items: EditableNote[]): Notes {
  const notes = structuredClone(original);
  for (const item of items) {
    if (item.category === "summary") {
      notes.summary = { zh: item.content.zh.text, en: item.content.en.text };
      continue;
    }
    const target = notes[item.category][item.position];
    if (!target) continue;
    target.text = { zh: item.content.zh.text, en: item.content.en.text };
    // Legacy projection; the UI uses per-language nullable content for pending translations.
    target.owner =
      item.content.zh.owner && item.content.en.owner
        ? { zh: item.content.zh.owner ?? "", en: item.content.en.owner ?? "" }
        : null;
    target.deadline =
      item.content.zh.deadline && item.content.en.deadline
        ? {
            zh: item.content.zh.deadline ?? "",
            en: item.content.en.deadline ?? "",
          }
        : null;
  }
  return notes;
}
export async function saveEdit(
  db: D1Database,
  meetingId: string,
  itemId: string,
  input: NoteWrite,
  event: "edit" | "retry" = "edit",
) {
  const now = new Date().toISOString();
  // json_set path is bound, never built from request SQL. The same CAS gates job and revision creation.
  await db.batch([
    db
      .prepare(
        `UPDATE note_items SET content_json = json_set(content_json, ?, json(?)), version = version + 1,
      origin = 'human', source_language = ?, sync_status = 'pending', active_job_id = ?, error_code = NULL, updated_at = ?
      WHERE meeting_id = ? AND id = ? AND version = ? AND NOT EXISTS (SELECT 1 FROM note_sync_jobs WHERE id = ?)`,
      )
      .bind(
        `$.${input.language}`,
        JSON.stringify(input.content),
        input.language,
        input.requestId,
        now,
        meetingId,
        itemId,
        input.expectedVersion,
        input.requestId,
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO note_sync_jobs (id, meeting_id, item_id, version, source_language, source_json, created_at)
      SELECT ?, meeting_id, id, version, source_language, ?, ? FROM note_items WHERE meeting_id = ? AND id = ? AND active_job_id = ?`,
      )
      .bind(
        input.requestId,
        JSON.stringify(input.content),
        now,
        meetingId,
        itemId,
        input.requestId,
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO note_revisions SELECT ?, meeting_id, id, version, ?, source_language, content_json, ? FROM note_items WHERE meeting_id = ? AND id = ? AND active_job_id = ?`,
      )
      .bind(
        `${input.requestId}:edit`,
        event,
        now,
        meetingId,
        itemId,
        input.requestId,
      ),
    db
      .prepare(
        `UPDATE meetings SET updated_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM note_items WHERE meeting_id = ? AND id = ? AND active_job_id = ?)`,
      )
      .bind(now, meetingId, meetingId, itemId, input.requestId),
  ]);
  const job = await readJob(db, input.requestId);
  // Repeated HTTP submissions must have the same scope, base version and source payload.
  const accepted = Boolean(
    job &&
      job.meeting_id === meetingId &&
      job.item_id === itemId &&
      job.version === input.expectedVersion + 1 &&
      job.source_language === input.language &&
      job.source_json === JSON.stringify(input.content),
  );
  return { accepted, job };
}
export async function publishTranslation(
  db: D1Database,
  job: NoteJob,
  result: NoteContent,
  usage: unknown,
) {
  const now = new Date().toISOString();
  const target = job.source_language === "zh" ? "en" : "zh";
  await db.batch([
    db
      .prepare(
        `UPDATE note_sync_jobs SET result_json = ?, usage_json = ? WHERE id = ?`,
      )
      .bind(JSON.stringify(result), JSON.stringify(usage), job.id),
    db
      .prepare(
        `UPDATE note_items SET content_json = json_set(content_json, ?, json(?)), version = version + 1, sync_status = 'synced', error_code = NULL, updated_at = ?
      WHERE meeting_id = ? AND id = ? AND version = ? AND active_job_id = ? AND sync_status = 'pending'`,
      )
      .bind(
        `$.${target}`,
        JSON.stringify(result),
        now,
        job.meeting_id,
        job.item_id,
        job.version,
        job.id,
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO note_revisions SELECT ?, meeting_id, id, version, 'translated', ?, content_json, ? FROM note_items WHERE meeting_id = ? AND id = ? AND active_job_id = ? AND version = ? AND sync_status = 'synced'`,
      )
      .bind(
        `${job.id}:translated`,
        target,
        now,
        job.meeting_id,
        job.item_id,
        job.id,
        job.version + 1,
      ),
    db
      .prepare(
        `UPDATE note_sync_jobs SET status = CASE WHEN EXISTS (SELECT 1 FROM note_revisions WHERE id = ?) THEN 'completed' ELSE 'superseded' END, completed_at = ? WHERE id = ?`,
      )
      .bind(`${job.id}:translated`, now, job.id),
  ]);
}
export async function failTranslation(
  db: D1Database,
  job: NoteJob,
  code: string,
) {
  await db.batch([
    db
      .prepare(
        `UPDATE note_sync_jobs SET status = 'failed', error_code = ?, completed_at = ? WHERE id = ? AND status NOT IN ('completed','superseded')`,
      )
      .bind(code, new Date().toISOString(), job.id),
    db
      .prepare(
        `UPDATE note_items SET sync_status = 'failed', error_code = ? WHERE meeting_id = ? AND id = ? AND version = ? AND active_job_id = ? AND sync_status = 'pending'`,
      )
      .bind(code, job.meeting_id, job.item_id, job.version, job.id),
  ]);
}
