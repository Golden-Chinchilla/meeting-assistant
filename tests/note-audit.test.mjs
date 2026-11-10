import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyApprovals,
  reviewInput,
} from "../src/server/services/note-audit.ts";
const item = {
  text: { zh: "报告问题", en: "Report issue" },
  evidence: [0],
  owner: { zh: "B", en: "B" },
  deadline: null,
};
const notes = {
  summary: { zh: "摘要", en: "Summary" },
  topics: [],
  decisions: [],
  actions: [item, { ...item, text: { zh: "提议", en: "Proposal" } }],
  openQuestions: [],
};
const transcript = {
  segments: [
    {
      id: 0,
      speaker: "B",
      start: 0,
      end: 1000,
      text: "I'm going to report that to him.",
    },
    {
      id: 1,
      speaker: "A",
      start: 1000,
      end: 2000,
      text: "I agree with the proposal.",
    },
  ],
  durationSeconds: 2,
  language: "en",
  model: "test",
};
test("audit publishes only approved actions while preserving paired text and nullable fields", () => {
  const result = applyApprovals(notes, transcript, [
    {
      category: "actions",
      index: 0,
      segmentId: 0,
      quote: "I'm going to report that",
    },
  ]);
  assert.deepEqual(result.actions, [item]);
  assert.equal(notes.actions.length, 2);
  assert.equal(result.actions[0].deadline, null);
});
test("no approvals means no confirmed decisions or actions", () => {
  const result = applyApprovals(
    { ...notes, decisions: [item] },
    transcript,
    [],
  );
  assert.deepEqual(result.actions, []);
  assert.deepEqual(result.decisions, []);
});
test("a quote from an uncited segment cannot support a claim", () => {
  assert.deepEqual(
    applyApprovals(notes, transcript, [
      {
        category: "actions",
        index: 0,
        segmentId: 1,
        quote: "I agree with the proposal.",
      },
    ]).actions,
    [],
  );
});
test("invented quotations and unknown items are rejected", () => {
  for (const approval of [
    {
      category: "actions",
      index: 0,
      segmentId: 0,
      quote: "I will finish it tomorrow.",
    },
    {
      category: "actions",
      index: 9,
      segmentId: 0,
      quote: "I'm going to report that",
    },
  ])
    assert.deepEqual(applyApprovals(notes, transcript, [approval]).actions, []);
});

test("one invalid approval cannot suppress a separately grounded commitment", () => {
  const result = applyApprovals(notes, transcript, [
    {
      category: "actions",
      index: 0,
      segmentId: 0,
      quote: "I'm going to report that",
    },
    {
      category: "actions",
      index: 1,
      segmentId: 0,
      quote: "I will finish tomorrow.",
    },
  ]);
  assert.deepEqual(result.actions, [item]);
});

test("review includes later qualifications and both language claims without expanding valid citation IDs", () => {
  const source = {
    segments: [
      {
        id: 0,
        speaker: "A",
        start: 0,
        end: 1000,
        text: "We could target 18 to 45.",
      },
      { id: 1, speaker: "B", start: 1000, end: 2000, text: "Agreed." },
      {
        id: 2,
        speaker: "A",
        start: 2000,
        end: 3000,
        text: "Actually we will confirm the range later.",
      },
      { id: 3, speaker: "C", start: 3000, end: 4000, text: "Next topic." },
      { id: 9, speaker: "C", start: 9000, end: 10000, text: "Unrelated." },
    ],
    durationSeconds: 10,
    language: "en",
    model: "test",
  };
  const decision = {
    text: { zh: "确定为18至45岁", en: "Target ages 18 to 45" },
    owner: null,
    deadline: null,
    evidence: [0, 1],
  };
  const input = reviewInput(
    { ...notes, actions: [], decisions: [decision] },
    source,
  );
  assert.deepEqual(
    input.context.map((s) => s.id),
    [0, 1, 2, 3],
  );
  assert.deepEqual(input.candidates[0].claim, decision.text);
  assert.deepEqual(input.candidates[0].evidence, [0, 1]);
  assert.deepEqual(
    applyApprovals({ ...notes, actions: [], decisions: [decision] }, source, [
      {
        category: "decisions",
        index: 0,
        segmentId: 2,
        quote: "confirm the range later",
      },
    ]).decisions,
    [],
  );
});
