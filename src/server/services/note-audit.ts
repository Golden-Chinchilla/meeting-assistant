import type { Notes, Transcript } from '../../shared/processing';
export interface Approval { category: 'decisions' | 'actions'; index: number; segmentId: number; quote: string }
export function applyApprovals(notes: Notes, transcript: Transcript, approvals: Approval[]): Notes {
  const approved = new Set<string>();
  const normalized = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  for (const approval of approvals) {
    const item = notes[approval.category][approval.index];
    const segment = transcript.segments.find(s => s.id === approval.segmentId);
    if (!item || !item.evidence.includes(approval.segmentId) || !segment || !normalized(approval.quote) || !normalized(segment.text).includes(normalized(approval.quote))) continue;
    approved.add(`${approval.category}:${approval.index}`);
  }
  return { ...notes, decisions: notes.decisions.filter((_,i) => approved.has(`decisions:${i}`)), actions: notes.actions.filter((_,i) => approved.has(`actions:${i}`)) };
}
