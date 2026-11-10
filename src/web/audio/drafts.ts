import { openDB, type DBSchema } from 'idb';

export interface Recording {
  id: string; userId: string; meetingId: string; name: string; mime: string;
  size: number; durationMs: number; createdAt: number; state: 'recording' | 'ready' | 'interrupted';
}
interface AudioDB extends DBSchema {
  recordings: { key: string; value: Recording; indexes: { meeting: [string, string] } };
  chunks: { key: [string, number]; value: { recordingId: string; index: number; offset: number; blob: Blob }; indexes: { recording: string; position: [string, number] } };
}
const database = () => openDB<AudioDB>('meeting-audio-v1', 2, {
  upgrade(db, oldVersion, _newVersion, tx) {
    if (oldVersion >= 1) { tx.objectStore('chunks').createIndex('position', ['recordingId', 'offset']); return; }
    const recordings = db.createObjectStore('recordings', { keyPath: 'id' });
    recordings.createIndex('meeting', ['userId', 'meetingId']);
    const chunks = db.createObjectStore('chunks', { keyPath: ['recordingId', 'index'] });
    chunks.createIndex('recording', 'recordingId');
    chunks.createIndex('position', ['recordingId', 'offset']);
  },
});
export async function createRecording(recording: Recording) { const db = await database(); await db.put('recordings', recording); }
export async function appendChunk(id: string, index: number, blob: Blob, durationMs: number) {
  const db = await database();
  const tx = db.transaction(['recordings', 'chunks'], 'readwrite');
  const recording = await tx.objectStore('recordings').get(id);
  if (!recording) throw new Error('Local recording missing');
  await tx.objectStore('chunks').put({ recordingId: id, index, offset: recording.size, blob });
  await tx.objectStore('recordings').put({ ...recording, size: recording.size + blob.size, durationMs });
  await tx.done;
}
export async function finishRecording(id: string, state: 'ready' | 'interrupted', durationMs: number) {
  const db = await database();
  const tx = db.transaction('recordings', 'readwrite');
  const recording = await tx.store.get(id);
  if (recording) await tx.store.put({ ...recording, state, durationMs });
  await tx.done;
}
export async function recordingsFor(userId: string, meetingId: string) {
  const db = await database();
  return (await db.getAllFromIndex('recordings', 'meeting', [userId, meetingId])).sort((a, b) => b.createdAt - a.createdAt);
}
export async function discardRecording(id: string) {
  const db = await database();
  const tx = db.transaction(['recordings', 'chunks'], 'readwrite');
  let cursor = await tx.objectStore('chunks').index('recording').openCursor(id);
  while (cursor) { await cursor.delete(); cursor = await cursor.continue(); }
  await tx.objectStore('recordings').delete(id);
  await tx.done;
}
export async function readRecording(id: string, start: number, end: number) {
  const db = await database();
  const tx = db.transaction('chunks');
  const blobs: Blob[] = [];
  // Locate the chunk containing start; indexed lookup avoids rereading earlier audio.
  const position = tx.store.index('position');
  const previous = await position.openCursor(IDBKeyRange.bound([id, 0], [id, start]), 'prev');
  let cursor = await position.openCursor(IDBKeyRange.bound([id, previous?.value.offset ?? start], [id, end]));
  while (cursor) {
    const chunk = cursor.value;
    if (chunk.offset >= end) break;
    if (chunk.offset + chunk.blob.size > start) blobs.push(chunk.blob.slice(Math.max(0, start - chunk.offset), end - chunk.offset));
    cursor = await cursor.continue();
  }
  await tx.done;
  const result = new Blob(blobs);
  if (result.size !== end - start) throw new Error('Local recording data incomplete');
  return result;
}
