export function playingSegment<T extends { start: number; end: number }>(segments: readonly T[], timeMs: number): T | undefined {
  if (!Number.isFinite(timeMs) || timeMs < 0) return undefined;
  // Overlapping voices may coexist; follow the active turn with the latest start.
  let current: T | undefined;
  for (const segment of segments) {
    if (segment.start <= timeMs && timeMs < segment.end && (!current || segment.start >= current.start)) current = segment;
  }
  return current;
}
