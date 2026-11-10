-- Per-utterance display overrides; null inherits the meeting speaker label.
CREATE TABLE segment_speaker_names (
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  segment_id INTEGER NOT NULL CHECK(segment_id >= 0),
  name TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (meeting_id, segment_id)
);
