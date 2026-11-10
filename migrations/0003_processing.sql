CREATE TABLE meeting_processing (
  meeting_id TEXT PRIMARY KEY REFERENCES meetings(id) ON DELETE CASCADE,
  workflow_id TEXT NOT NULL,
  provider_job_id TEXT,
  submission_started INTEGER NOT NULL DEFAULT 0,
  transcript_key TEXT,
  notes_key TEXT,
  error_code TEXT,
  usage_json TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT
);
