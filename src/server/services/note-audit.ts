import type { Notes, Transcript } from "../../shared/processing";
export interface Approval {
  category: "decisions" | "actions";
  index: number;
  segmentId: number;
  quote: string;
}
export function applyApprovals(
  notes: Notes,
  transcript: Transcript,
  approvals: Approval[],
): Notes {
  const approved = new Set<string>();
  const normalized = (s: string) =>
    s
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[–—]/g, "-")
      .replace(/\s+/g, " ")
      .trim();
  for (const approval of approvals) {
    const item = notes[approval.category][approval.index];
    const segment = transcript.segments.find(
      (s) => s.id === approval.segmentId,
    );
    if (
      !item ||
      !item.evidence.includes(approval.segmentId) ||
      !segment ||
      !normalized(approval.quote) ||
      !normalized(segment.text).includes(normalized(approval.quote))
    )
      continue;
    approved.add(`${approval.category}:${approval.index}`);
  }
  return {
    ...notes,
    decisions: notes.decisions.filter((_, i) => approved.has(`decisions:${i}`)),
    actions: notes.actions.filter((_, i) => approved.has(`actions:${i}`)),
  };
}

// The auditor sees cited turns plus neighboring qualifiers/corrections once,
// while an approval must still quote an item's original evidence IDs.
export function reviewInput(notes: Notes, transcript: Transcript) {
  const candidates = (["decisions", "actions"] as const).flatMap((category) =>
    notes[category].map((item, index) => ({
      category,
      index,
      claim: item.text,
      owner: item.owner,
      deadline: item.deadline,
      evidence: item.evidence,
    })),
  );
  const ids = new Set(
    candidates.flatMap((candidate) =>
      candidate.evidence.flatMap((id) => [id - 2, id - 1, id, id + 1, id + 2]),
    ),
  );
  return {
    candidates,
    context: transcript.segments.filter((segment) => ids.has(segment.id)),
  };
}
