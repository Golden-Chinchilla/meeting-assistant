-- Optional user-supplied count, immutable once a provider job has been submitted.
ALTER TABLE meeting_processing ADD COLUMN expected_speakers INTEGER
  CHECK (expected_speakers IS NULL OR (expected_speakers >= 1 AND expected_speakers <= 30));
