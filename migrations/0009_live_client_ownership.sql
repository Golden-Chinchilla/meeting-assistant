-- A browser operation owns the session lifecycle separately from each socket.
-- Late cleanup from an old operation cannot end a newer client's session.
ALTER TABLE live_sessions ADD COLUMN client_id TEXT;
