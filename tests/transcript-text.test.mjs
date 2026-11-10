import assert from "node:assert/strict";
import { test } from "node:test";
import {
  transcriptText,
  readableSegment,
} from "../src/server/services/transcript-text.ts";
test("Mandarin token spaces become readable Chinese without changing spoken characters", () => {
  const raw = "好， 嗯， 咱 们 今天 针 对 手 机 产 品 进 行 研 讨。";
  assert.equal(transcriptText(raw), "好，嗯，咱们今天针对手机产品进行研讨。");
  assert.equal(transcriptText(raw).replace(/\s/g, ""), raw.replace(/\s/g, ""));
});
test("English word boundaries and code-switch boundaries are preserved", () => {
  const raw =
    "我 觉得 machine learning 和 deep learning 都 很 useful。 Boys and girls play tennis.";
  assert.equal(
    transcriptText(raw),
    "我觉得 machine learning 和 deep learning 都很 useful。 Boys and girls play tennis.",
  );
  assert.equal(
    transcriptText("I'm going to report that to him."),
    "I'm going to report that to him.",
  );
});
test("paragraphs, numbers and repetitions remain intact", () => {
  const raw = "我 我 想 说 18 到 45 岁\n下 一 个 议 题： 产 品 设 计。";
  assert.equal(
    transcriptText(raw),
    "我我想说 18 到 45 岁\n下一个议题：产品设计。",
  );
});

test("common English contractions are joined without guessing arbitrary word fragments", () => {
  assert.equal(
    transcriptText("I don 't think it 's right. They 're here. es pecially."),
    "I don't think it's right. They're here. es pecially.",
  );
});
test("new and legacy transcripts retain verbatim provider text and stable IDs", () => {
  const original = {
    id: 3,
    speaker: "A",
    start: 100,
    end: 1000,
    text: "手 机 很 好。",
  };
  const shown = readableSegment(original);
  assert.equal(shown.text, "手机很好。");
  assert.equal(shown.rawText, original.text);
  assert.equal(shown.id, original.id);
  assert.deepEqual(readableSegment(shown), shown);
  assert.equal(original.text, "手 机 很 好。");
});
