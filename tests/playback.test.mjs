import { test } from "node:test";
import assert from "node:assert/strict";
import { playingSegment } from "../src/web/audio/playback.ts";
const turns = [
  { id: 1, start: 0, end: 1000 }, { id: 2, start: 1000, end: 2500 },
  { id: 3, start: 4000, end: 8000 }, { id: 4, start: 5000, end: 6000 },
];
test("playback follows exact boundaries and clears the active row in silence or after the last turn", () => {
  assert.equal(playingSegment(turns, 0)?.id, 1);
  assert.equal(playingSegment(turns, 999)?.id, 1);
  assert.equal(playingSegment(turns, 1000)?.id, 2);
  assert.equal(playingSegment(turns, 2500), undefined);
  assert.equal(playingSegment(turns, 8000), undefined);
});
test("overlapping turns follow the latest active speaker and return to a still-active earlier turn", () => {
  assert.equal(playingSegment(turns, 5500)?.id, 4);
  assert.equal(playingSegment(turns, 6500)?.id, 3);
});
test("forward and backward seeks select from actual media time rather than a running counter", () => {
  assert.equal(playingSegment(turns, 4500)?.id, 3);
  assert.equal(playingSegment(turns, 1500)?.id, 2);
  assert.equal(playingSegment(turns, 1500)?.id, 2);
  for (const invalid of [-1, NaN, Infinity]) assert.equal(playingSegment(turns, invalid), undefined);
  assert.equal(playingSegment([], 0), undefined);
});
