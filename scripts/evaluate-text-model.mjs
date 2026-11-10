import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { build } from "vite";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

if (process.env.RUN_PAID_MODEL_EVAL !== "1") throw Error("Requires explicit RUN_PAID_MODEL_EVAL=1; this calls paid text models.");
const model = process.argv[2];
if (!model || !/^[a-z0-9.-]+\/[a-z0-9.-]+$/.test(model)) throw Error("Pass an explicit Gateway model ID.");
process.loadEnvFile(".dev.vars");
if (!process.env.AI_GATEWAY_API_KEY) throw Error("AI_GATEWAY_API_KEY missing");
const fingerprint = createHash("sha256");
for (const path of ["scripts/evaluate-text-model.mjs", "scripts/model-eval-entry.ts", "src/server/services/model.ts", "src/server/services/notes.ts", "src/server/services/note-translation.ts", "src/server/services/note-audit.ts", "src/shared/processing.ts", "src/shared/notes.ts", ".local-test/actual-transcript.json", ".local-test/language-audio/alimeeting-zh-context-review-production-result.json", ".local-test/language-audio/ascend-mixed-two-speakers-production-result.json"])
  fingerprint.update(await readFile(path));
const sourceFingerprint = fingerprint.digest("hex");
const out = resolve(".local-test/text-model-eval", model.replaceAll("/", "-"), sourceFingerprint.slice(0, 12));
await mkdir(out, { recursive: true, mode: 0o700 });
await build({ configFile: false, logLevel: "error", build: {
  ssr: resolve("scripts/model-eval-entry.ts"), outDir: resolve(".local-test/text-model-eval/sdk"), emptyOutDir: true,
  rolldownOptions: { output: { entryFileNames: "adapters.mjs" } },
} });
const { generateNotes, reviewNotes, translateNote, applyApprovals } = await import(pathToFileURL(resolve(".local-test/text-model-eval/sdk/adapters.mjs")));
const env = { AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY, AI_GATEWAY_MODEL: model,
  APP_ENV: "development", ALLOW_LOCAL_TRANSLATION: "true" };
const reportPath = resolve(out, "report.json");
const report = await readFile(reportPath, "utf8").then(JSON.parse).catch(() => ({ model, sourceFingerprint, beganAt: new Date().toISOString(), calls: {}, results: {} }));
assert.equal(report.model, model);
async function save() { await writeFile(reportPath, JSON.stringify(report, null, 2), { mode: 0o600 }); }
async function call(id, task) {
  if (report.calls[id]?.ok) return report.calls[id].result;
  if (report.calls[id] && !process.argv.includes("--retry-failed")) throw Error(`Inspect ${id} before explicitly retrying a potentially billed call.`);
  report.calls[id] = { startedAt: new Date().toISOString() }; await save();
  console.log(`Calling ${id} with ${model}`);
  const start = performance.now();
  try {
    const result = await task();
    report.calls[id] = { ok: true, elapsedMs: Math.round(performance.now() - start), result };
    await save(); console.log(`Completed ${id} (${report.calls[id].elapsedMs}ms)`); return result;
  } catch (error) {
    report.calls[id] = { ok: false, elapsedMs: Math.round(performance.now() - start), error: { name: error?.name, status: error?.statusCode,
      message: String(error?.message ?? "Unknown error").replaceAll(process.env.AI_GATEWAY_API_KEY, "[REDACTED]").slice(0, 300) } };
    await save(); throw Error(`Call ${id} failed; details saved privately. No automatic retry.`);
  }
}
const cases = [
  ["english-long", ".local-test/actual-transcript.json"],
  ["mandarin", ".local-test/language-audio/alimeeting-zh-context-review-production-result.json"],
  ["mixed", ".local-test/language-audio/ascend-mixed-two-speakers-production-result.json"],
];
for (const [id, path] of cases) {
  const saved = JSON.parse(await readFile(path, "utf8")), transcript = saved.transcript ?? saved;
  const generated = await call(`${id}-generate`, () => generateNotes(env, transcript));
  const reviewed = await call(`${id}-review`, () => reviewNotes(env, transcript, generated.notes));
  const notes = applyApprovals(generated.notes, transcript, reviewed.audit.approvals);
  assert.ok(notes.summary.zh && notes.summary.en);
  assert.ok(notes.topics.length);
  if (id === "mixed") assert.equal(notes.decisions.length + notes.actions.length, 0, "Sports conversation contains no meeting decisions or assigned actions");
  if (id === "mandarin") assert.doesNotMatch(JSON.stringify([...notes.decisions, ...notes.actions]), /18\s*(?:到|至|[-–])\s*(?:45|50)|十八到|18.{0,16}(?:45|50)/, "Disputed age range must remain unconfirmed");
  if (id === "english-long") assert.ok(notes.actions.length >= 2, "Retain both explicit future commitments from the full meeting");
  if (id === "mixed") {
    assert.doesNotMatch(JSON.stringify(notes), /\b(?:she|he|her|his|hers)\b|她|他表示|他说/i, "Do not invent speaker gender in the sports transcript");
  }
  report.results[id] = { durationSeconds: transcript.durationSeconds, segments: transcript.segments.length, notes };
  await save(); console.log(`Validated ${id}: ${notes.topics.length} topics, ${notes.decisions.length} decisions, ${notes.actions.length} actions`);
}
const negativeTranscript = { segments: [
  { id: 0, speaker: "A", start: 0, end: 1000, text: "We propose a budget of 200 dollars." },
  { id: 1, speaker: "B", start: 1000, end: 2000, text: "Agreed." },
  { id: 2, speaker: "A", start: 2000, end: 3000, text: "Correction: that budget is not approved. We will decide the amount next week." },
], durationSeconds: 3, language: "en", model: "constructed text regression, not audio recognition" };
const negativeNotes = { summary: { zh: "预算讨论", en: "Budget discussion" }, topics: [], actions: [], openQuestions: [],
  decisions: [{ text: { zh: "预算确定为200美元", en: "The budget is confirmed at 200 dollars." }, evidence: [0, 1], owner: null, deadline: null }] };
const rejected = await call("retracted-decision-review", () => reviewNotes(env, negativeTranscript, negativeNotes));
assert.equal(applyApprovals(negativeNotes, negativeTranscript, rejected.audit.approvals).decisions.length, 0);
const zh = { text: "PDF 导出只是建议，尚未决定。我们将于下周五确认预算，金额目前未定。", owner: null, deadline: null };
const en = { text: "PDF export remains a proposal, not a decision. The budget amount is still undecided; we will confirm it next Friday.", owner: null, deadline: null };
const english = await call("translate-zh-en", () => translateNote(env, zh, "zh"));
assert.match(english.content.text, /PDF/i); assert.match(english.content.text, /Friday/i);
assert.equal(english.content.owner, null); assert.equal(english.content.deadline, null);
const chinese = await call("translate-en-zh", () => translateNote(env, en, "en"));
assert.match(chinese.content.text, /PDF/i); assert.match(chinese.content.text, /下周五|下星期五|下个星期五|下个周五/);
assert.equal(chinese.content.owner, null); assert.equal(chinese.content.deadline, null);
const assigned = { text: "由小李在7月20日之前整理测试结果，PDF 导出仍未确认。", owner: "小李", deadline: "7月20日之前" };
const assignedResult = await call("translate-owner-deadline", () => translateNote(env, assigned, "zh"));
assert.ok(assignedResult.content.owner); assert.match(assignedResult.content.deadline, /20/);
report.completedAt = new Date().toISOString(); await save();
console.log(`All text model checks passed for ${model}. Results saved under ignored .local-test; no ASR or production meetings changed.`);
