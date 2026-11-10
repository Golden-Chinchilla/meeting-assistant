// ASR may insert word/token spaces into Chinese. Normalize typography only;
// retain Latin word boundaries, code-switch boundaries and paragraph breaks.
export function transcriptText(raw: string) {
  return raw
    .replace(/(?<=\p{L})[ \t]+(?=['’](?:s|t|re|ve|ll|d|m)\b)/giu, "")
    .replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, "")
    .replace(/[ \t]+(?=[，。！？；：、）》】」』])/gu, "")
    .replace(/(?<=[，。！？；：、（《【「『])[ \t]+(?=\p{Script=Han})/gu, "");
}

export function readableSegment<T extends { text: string; rawText?: string }>(
  segment: T,
): T & { rawText?: string } {
  const text = transcriptText(segment.text);
  return {
    ...segment,
    text,
    ...(text !== segment.text && !segment.rawText
      ? { rawText: segment.text }
      : {}),
  };
}
