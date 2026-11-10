-- Original generated notes remain in private R2. D1 is the editable projection.
CREATE TABLE note_documents (
  meeting_id TEXT PRIMARY KEY REFERENCES meetings(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE note_items (
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  category TEXT NOT NULL,
  position INTEGER NOT NULL,
  content_json TEXT NOT NULL,
  evidence_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  origin TEXT NOT NULL DEFAULT 'ai',
  source_language TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  active_job_id TEXT,
  error_code TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (meeting_id, id)
);
CREATE TABLE note_sync_jobs (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  source_language TEXT NOT NULL,
  source_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  result_json TEXT,
  usage_json TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (meeting_id, item_id) REFERENCES note_items(meeting_id, id) ON DELETE CASCADE
);
CREATE TABLE note_revisions (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  event TEXT NOT NULL,
  language TEXT,
  content_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (meeting_id, item_id) REFERENCES note_items(meeting_id, id) ON DELETE CASCADE
);
CREATE INDEX note_revision_history ON note_revisions(meeting_id, item_id, created_at DESC, id DESC);
