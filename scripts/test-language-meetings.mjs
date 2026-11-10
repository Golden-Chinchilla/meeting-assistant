// Explicit paid acceptance, through the application's real upload/Workflow/API path.
// Credentials, audio and full model outputs stay under ignored .local-test/.
import assert from "node:assert/strict";
import {
  readFile,
  writeFile,
  chmod,
  open,
  stat,
  mkdir,
} from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
if (process.env.RUN_PAID_ACCEPTANCE !== "1")
  throw Error("Paid AI calls require RUN_PAID_ACCEPTANCE=1.");
const production = process.argv.includes("--production");
const origin = production
  ? "https://meeting-assistant.gaojieli2020.workers.dev"
  : "http://127.0.0.1:5173";
const option = process.argv.indexOf("--case");
const requested = option < 0 ? null : process.argv[option + 1];
const labelOption = process.argv.indexOf("--label");
const runLabel = labelOption < 0 ? null : process.argv[labelOption + 1];
if (runLabel !== null && !/^[a-z0-9-]{1,32}$/.test(runLabel ?? ""))
  throw Error("Invalid run label");
const fixtures = JSON.parse(
  await readFile("docs/fixtures/language-cases.json", "utf8"),
).filter((c) => !requested || c.id === requested);
if (!fixtures.length) throw Error("Unknown case");
await mkdir(".local-test", { recursive: true });
const statePath = `.local-test/language-acceptance-${production ? "production" : "local"}.json`;
let saved = await readFile(statePath, "utf8")
  .then(JSON.parse)
  .catch(() => null);
let cookie = "";
async function api(path, method = "GET", body) {
  const r = await fetch(origin + "/api" + path, {
    method,
    headers: {
      Origin: origin,
      Cookie: cookie,
      "Content-Type": Buffer.isBuffer(body)
        ? "application/octet-stream"
        : "application/json",
    },
    body:
      body === undefined
        ? undefined
        : Buffer.isBuffer(body)
          ? body
          : JSON.stringify(body),
  });
  if (r.headers.get("set-cookie"))
    cookie = r.headers.get("set-cookie").split(";")[0];
  if (!r.ok) {
    const error = await r.json().catch(() => null);
    throw Error(
      `API status ${r.status}: ${error?.error?.code ?? "UNKNOWN"} (${path})`,
    );
  }
  return r.status === 204 ? null : r.json();
}
async function persist() {
  await writeFile(statePath, JSON.stringify(saved, null, 2), { mode: 0o600 });
  await chmod(statePath, 0o600);
}
if (!saved) {
  const existing = production
    ? await readFile(".local-test/acceptance.json", "utf8")
        .then(JSON.parse)
        .catch(() => null)
    : null;
  if (existing?.accessCode) {
    await api("/access/session", "POST", { code: existing.accessCode });
    saved = { accessCode: existing.accessCode, origin, cases: {} };
  } else {
    const access = await api("/access/codes", "POST", {});
    saved = { accessCode: access.accessCode, origin, cases: {} };
  }
  await persist();
} else {
  assert.equal(saved.origin, origin);
  await api("/access/session", "POST", { code: saved.accessCode });
}
for (const fixture of fixtures) {
  const filePath = `.local-test/language-audio/${fixture.file}`;
  assert.match(fixture.file, /^[a-zA-Z0-9_.-]+\.wav$/);
  const info = await stat(filePath),
    hash = createHash("sha256");
  for await (const b of createReadStream(filePath)) hash.update(b);
  const fingerprint = hash.digest("hex");
  assert.equal(
    fingerprint,
    fixture.sha256,
    "Fixture changed; do not reuse an older run",
  );
  const runKey = fixture.id + (runLabel ? ":" + runLabel : "");
  const artifactId = fixture.id + (runLabel ? "-" + runLabel : "");
  let run = saved.cases[runKey];
  if (!run) {
    const { meeting } = await api("/meetings", "POST", {
      title: fixture.title + (runLabel ? " · " + runLabel : ""),
    });
    run = saved.cases[runKey] = {
      meetingId: meeting.id,
      fingerprint,
      source: fixture.source,
      startedAt: new Date().toISOString(),
    };
    await persist();
  }
  assert.equal(run.fingerprint, fingerprint);
  const route = `/meetings/${run.meetingId}`;
  const { meeting } = await api(route);
  if (!meeting.audio) {
    const { upload } = await api(route + "/upload", "POST", {
      name: fixture.file,
      size: info.size,
      durationMs: Math.round(fixture.durationSeconds * 1000),
      fingerprint,
    });
    const partSize = 8 * 1024 * 1024,
      file = await open(filePath, "r");
    try {
      for (let part = 1; part <= Math.ceil(info.size / partSize); part++) {
        if (upload.parts.some((p) => p.partNumber === part)) continue;
        const bytes = Buffer.alloc(
          Math.min(partSize, info.size - (part - 1) * partSize),
        );
        await file.read(bytes, 0, bytes.length, (part - 1) * partSize);
        const target = await api(
          `${route}/uploads/${upload.id}/parts/${part}/sign`,
          "POST",
          {},
        );
        let etag;
        if (target.direct) {
          const r = await fetch(target.url, {
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream" },
            body: bytes,
          });
          if (!r.ok) throw Error("R2 part failed");
          etag = r.headers.get("etag")?.replaceAll('"', "");
        } else {
          const result = await api(
            target.url.replace(/^\/api/, ""),
            "PUT",
            bytes,
          );
          etag = result.etag;
        }
        await api(
          `${route}/uploads/${upload.id}/parts/${part}/receipt`,
          "POST",
          { etag },
        );
      }
    } finally {
      await file.close();
    }
    await api(`${route}/uploads/${upload.id}/complete`, "POST", {});
  }
  if (process.argv.includes("--upload-only")) {
    console.log(fixture.id + ": uploaded; ready for manual UI processing");
    continue;
  }
  let processing = await api(route + "/processing");
  if (processing.status === "failed" && !process.argv.includes("--retry"))
    throw Error(
      `${fixture.id}: ${processing.errorCode}; inspect before --retry (may bill again)`,
    );
  if (["queued", "failed"].includes(processing.status)) {
    await api(route + "/process", "POST", {
      speakersExpected: fixture.speakersExpected ?? null,
    });
    console.log(fixture.id + ": paid processing started");
  }
  let previous = "";
  for (let i = 0; i < 200; i++) {
    processing = await api(route + "/processing");
    if (processing.status !== previous) {
      console.log(fixture.id + ": " + processing.status);
      previous = processing.status;
    }
    if (["completed", "failed"].includes(processing.status)) break;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  run.status = processing.status;
  run.errorCode = processing.errorCode;
  await persist();
  assert.equal(
    processing.status,
    "completed",
    `${fixture.id}: ${processing.errorCode ?? "not completed"}`,
  );
  const segments = [];
  let offset = 0,
    page;
  do {
    page = await api(route + `/transcript?offset=${offset}`);
    segments.push(...page.segments);
    offset = page.next;
  } while (offset !== null);
  assert.equal(segments.length, page.total);
  assert.ok(segments.length > 2);
  for (const segment of segments) {
    assert.doesNotMatch(
      segment.text,
      /\p{Script=Han}[ \t]+(?=\p{Script=Han})/u,
    );
    if (segment.rawText)
      assert.equal(
        segment.text.replace(/\s/g, ""),
        segment.rawText.replace(/\s/g, ""),
      );
  }
  const speakers = [...new Set(segments.map((s) => s.speaker))];
  assert.ok(
    speakers.length >= fixture.minimumSpeakers,
    `Only ${speakers.length} speakers`,
  );
  if (fixture.speakersExpected) {
    assert.equal(
      speakers.length,
      fixture.speakersExpected,
      "Known speaker count not respected",
    );
    assert.equal(processing.speakersExpected, fixture.speakersExpected);
    assert.deepEqual(
      await api(route + "/process", "POST", {
        speakersExpected: fixture.speakersExpected,
      }),
      { started: false },
    );
    const conflict = await fetch(origin + "/api" + route + "/process", {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ speakersExpected: fixture.speakersExpected + 1 }),
    });
    assert.equal(conflict.status, 409);
  }
  const text = segments.map((s) => s.text).join("\n");
  assert.ok(
    (text.match(/[\u3400-\u9fff]/g) ?? []).length > 50,
    "Chinese speech missing",
  );
  const preserved = (fixture.englishTerms ?? []).filter((term) =>
    text.toLowerCase().includes(term.toLowerCase()),
  );
  assert.ok(
    preserved.length >= (fixture.minimumEnglishTerms ?? 0),
    "English code-switch terms missing",
  );
  const notes = processing.notes;
  assert.ok(notes?.summary.zh && notes.summary.en);
  for (const category of ["topics", "actions", "decisions", "openQuestions"])
    for (const item of notes[category]) {
      assert.ok(item.text.zh && item.text.en);
      assert.ok(item.evidence.length);
      assert.ok(item.evidence.every((id) => segments.some((s) => s.id === id)));
      if (item.owner) assert.ok(item.owner.zh && item.owner.en);
      if (item.deadline) assert.ok(item.deadline.zh && item.deadline.en);
    }
  if (fixture.noOperationalCommitments) {
    assert.equal(
      notes.actions.length,
      0,
      "Casual discussion is not an accepted future task",
    );
    assert.equal(
      notes.decisions.length,
      0,
      "Personal preferences are not confirmed operational decisions",
    );
    for (const category of ["topics", "actions", "decisions", "openQuestions"])
      for (const item of notes[category]) {
        assert.equal(item.owner, null);
        assert.equal(item.deadline, null);
      }
  }
  if (process.argv.includes("--check-deferred-range"))
    for (const category of ["decisions", "actions"])
      for (const item of notes[category])
        assert.doesNotMatch(
          item.text.zh,
          /(?:18|十八).*(?:35|45|50|三十五|四十五|五十)/,
          "Do not confirm a disputed age range",
        );
  const replay = await fetch(origin + "/api" + route + "/audio", {
    headers: { Cookie: cookie, Range: "bytes=0-43" },
  });
  assert.equal(replay.status, 206);
  assert.equal((await replay.arrayBuffer()).byteLength, 44);
  const second = await fetch(origin + "/api/access/session", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ code: saved.accessCode }),
  });
  assert.equal(second.status, 200);
  const otherCookie = second.headers.get("set-cookie").split(";")[0];
  const recovered = await fetch(origin + "/api" + route + "/processing", {
    headers: { Cookie: otherCookie },
  });
  assert.equal(recovered.status, 200);
  assert.deepEqual((await recovered.json()).notes, notes);
  run.result = {
    speakersExpected: processing.speakersExpected,
    referenceSpeakers: fixture.referenceSpeakers ?? null,
    speakerCountMatchesReference: fixture.referenceSpeakers
      ? fixture.referenceSpeakers === speakers.length
      : null,
    segments: segments.length,
    speakers,
    language: page.language,
    model: page.model,
    durationSeconds: page.durationSeconds,
    preservedEnglishTerms: preserved,
    categories: Object.fromEntries(
      ["topics", "decisions", "actions", "openQuestions"].map((c) => [
        c,
        notes[c].length,
      ]),
    ),
    completedAt: processing.completedAt,
    verifiedAt: new Date().toISOString(),
  };
  await writeFile(
    `.local-test/language-audio/${artifactId}-${production ? "production" : "local"}-result.json`,
    JSON.stringify(
      {
        processing,
        transcript: { ...page, segments, next: null, total: segments.length },
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  await persist();
  console.log(fixture.id + ": " + JSON.stringify(run.result));
}
console.log("Credentials saved locally; no access codes or API keys printed.");
