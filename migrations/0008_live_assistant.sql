CREATE TABLE live_sessions (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ended_at INTEGER,
  connection_id TEXT,
  connected_until INTEGER NOT NULL DEFAULT 0,
  asking_id TEXT,
  asking_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX live_sessions_meeting ON live_sessions(meeting_id, created_at DESC);
CREATE TABLE live_turns (
  session_id TEXT NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(session_id, id)
);
CREATE TABLE live_answers (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT,
  language TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending', 'completed', 'failed')),
  created_at INTEGER NOT NULL,
  model TEXT,
  speech_key TEXT,
  speech_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX live_answers_session ON live_answers(session_id, created_at);
