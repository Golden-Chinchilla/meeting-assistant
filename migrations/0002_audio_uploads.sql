ALTER TABLE meetings ADD COLUMN audio_name TEXT;
ALTER TABLE meetings ADD COLUMN audio_type TEXT;
ALTER TABLE meetings ADD COLUMN audio_size INTEGER;
ALTER TABLE meetings ADD COLUMN audio_duration_ms INTEGER;
CREATE TABLE audio_uploads (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL UNIQUE REFERENCES meetings(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  upload_id TEXT,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  duration_ms INTEGER,
  fingerprint TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('initializing','uploading','finalizing','ready','aborting','removing')),
  created_at INTEGER NOT NULL
);
CREATE TABLE audio_upload_parts (
  upload_id TEXT NOT NULL REFERENCES audio_uploads(id) ON DELETE CASCADE,
  part_number INTEGER NOT NULL,
  etag TEXT NOT NULL,
  PRIMARY KEY(upload_id, part_number)
);
