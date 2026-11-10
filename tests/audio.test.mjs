import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const origin = process.env.TEST_ORIGIN ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname))
  throw new Error("Local-only test");
const partSize = 8 * 1024 * 1024;
function wav(seconds = 1, rate = 16000) {
  const length = Math.round(seconds * rate) * 2;
  const bytes = Buffer.alloc(44 + length);
  bytes.write("RIFF");
  bytes.writeUInt32LE(36 + length, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(length, 40);
  return bytes;
}
class Client {
  cookie = "";
  ip = `audio-test-${randomBytes(12).toString("hex")}`;
  async raw(path, method = "GET", data, extra = {}) {
    const response = await fetch(origin + "/api" + path, {
      method,
      headers: {
        Origin: origin,
        Cookie: this.cookie,
        "CF-Connecting-IP": this.ip,
        "Content-Type": Buffer.isBuffer(data)
          ? "application/octet-stream"
          : "application/json",
        ...extra,
      },
      body:
        data === undefined
          ? undefined
          : Buffer.isBuffer(data)
            ? data
            : JSON.stringify(data),
    });
    const cookie = response.headers.get("set-cookie");
    if (cookie) this.cookie = cookie.split(";")[0];
    return response;
  }
  async json(path, method = "GET", data) {
    const r = await this.raw(path, method, data);
    const b = r.status === 204 ? null : await r.json();
    return { status: r.status, data: b };
  }
}
async function part(client, meeting, upload, number, bytes) {
  const target = await client.json(
    `/meetings/${meeting}/uploads/${upload}/parts/${number}/sign`,
    "POST",
    {},
  );
  assert.equal(target.status, 200);
  assert.equal(target.data.direct, false);
  const result = await client.json(
    `/meetings/${meeting}/uploads/${upload}/parts/${number}`,
    "PUT",
    bytes,
  );
  assert.equal(result.status, 200);
  const receipt = await client.json(
    `/meetings/${meeting}/uploads/${upload}/parts/${number}/receipt`,
    "POST",
    { etag: result.data.etag },
  );
  assert.equal(
    receipt.status,
    204,
    `part ETag length=${result.data.etag.length}`,
  );
  return result.data.etag;
}
test("Audio lifecycle on real local D1 and R2", async (t) => {
  const owner = new Client(),
    other = new Client();
  const users = [];
  const meetings = [];
  let ownerCode;
  try {
    for (const c of [owner, other]) {
      const r = await c.json("/access/codes", "POST", {});
      assert.equal(r.status, 201);
      users.push(r.data.user.id);
      if (c === owner) ownerCode = r.data.accessCode;
    }
    const make = async () => {
      const r = await owner.json("/meetings", "POST", {
        title: "Audio integration",
      });
      assert.equal(r.status, 201);
      meetings.push(r.data.meeting.id);
      return r.data.meeting.id;
    };
    const begin = async (id, bytes, name = "test.wav", durationMs = 1000) =>
      owner.json(`/meetings/${id}/upload`, "POST", {
        name,
        size: bytes.length,
        durationMs,
        fingerprint: createHash("sha256").update(bytes).digest("hex"),
      });
    const id = await make(),
      bytes = wav();
    let upload;
    await t.test("validates input and ownership", async () => {
      assert.equal(
        (
          await owner.json(`/meetings/${id}/upload`, "POST", {
            name: "bad.exe",
            size: 100,
            fingerprint: "0".repeat(64),
            durationMs: 1000,
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await owner.json(`/meetings/${id}/upload`, "POST", {
            name: "test.wav",
            size: 1024 ** 3 + 1,
            fingerprint: "0".repeat(64),
            durationMs: 1000,
          })
        ).status,
        400,
      );
      assert.equal((await other.json(`/meetings/${id}/upload`)).status, 404);
      assert.equal((await other.raw(`/meetings/${id}/audio`)).status, 404);
    });
    await t.test(
      "processing endpoints enforce ownership and never bill local fixtures",
      async () => {
        assert.equal(
          (await other.json(`/meetings/${id}/processing`)).status,
          404,
        );
        assert.equal(
          (await other.json(`/meetings/${id}/transcript`)).status,
          404,
        );
        assert.equal(
          (await other.json(`/meetings/${id}/process`, "POST", {})).status,
          404,
        );
        assert.equal(
          (await owner.json(`/meetings/${id}/process`, "POST", {})).status,
          503,
        );
        for (const speakersExpected of [0, 31, 1.5, "2"])
          assert.equal(
            (
              await owner.json(`/meetings/${id}/process`, "POST", {
                speakersExpected,
              })
            ).status,
            400,
          );
        const result = await owner.json(`/meetings/${id}/processing`);
        assert.equal(result.status, 200);
        assert.equal(result.data.status, "draft");
        assert.equal(result.data.notes, null);
        assert.equal(result.data.hasTranscript, false);
        assert.equal(
          (await owner.json(`/meetings/${id}/transcript`)).status,
          404,
        );
        assert.equal(
          (await owner.json(`/meetings/${id}/transcript?offset=-1`)).status,
          400,
        );
      },
    );
    await t.test(
      "start is resumable and blocks premature completion/deletion",
      async () => {
        const r = await begin(id, bytes);
        assert.equal(r.status, 201);
        upload = r.data.upload.id;
        assert.equal((await begin(id, bytes)).data.upload.id, upload);
        assert.equal(
          (
            await owner.json(
              `/meetings/${id}/uploads/${upload}/complete`,
              "POST",
              {},
            )
          ).status,
          409,
        );
        assert.equal(
          (await owner.json(`/meetings/${id}`, "DELETE")).status,
          409,
        );
        assert.equal(
          (
            await other.json(
              `/meetings/${id}/uploads/${upload}/parts/1/sign`,
              "POST",
              {},
            )
          ).status,
          404,
        );
        assert.equal(
          (
            await owner.json(
              `/meetings/${id}/uploads/${upload}/parts/2/sign`,
              "POST",
              {},
            )
          ).status,
          400,
        );
      },
    );
    await t.test(
      "uploads exact bytes, persists receipts and completes idempotently",
      async () => {
        await part(owner, id, upload, 1, bytes);
        assert.equal(
          (await owner.json(`/meetings/${id}/upload`)).data.upload.parts.length,
          1,
        );
        const complete = await owner.json(
          `/meetings/${id}/uploads/${upload}/complete`,
          "POST",
          {},
        );
        assert.equal(complete.status, 200);
        assert.equal(complete.data.meeting.audio.size, bytes.length);
        assert.equal(complete.data.meeting.status, "queued");
        assert.equal((await begin(id, bytes)).data.upload.state, "ready");
        assert.equal(
          (
            await owner.json(
              `/meetings/${id}/uploads/${upload}/complete`,
              "POST",
              {},
            )
          ).status,
          200,
        );
        assert.equal(
          (await owner.json(`/meetings/${id}`, "DELETE")).status,
          409,
        );
      },
    );
    await t.test(
      "streams authenticated full, HEAD, byte and suffix ranges",
      async () => {
        const full = await owner.raw(`/meetings/${id}/audio`);
        assert.equal(full.status, 200);
        assert.equal(full.headers.get("accept-ranges"), "bytes");
        assert.deepEqual(Buffer.from(await full.arrayBuffer()), bytes);
        const head = await owner.raw(`/meetings/${id}/audio`, "HEAD");
        assert.equal(Number(head.headers.get("content-length")), bytes.length);
        assert.equal((await head.arrayBuffer()).byteLength, 0);
        const range = await owner.raw(
          `/meetings/${id}/audio`,
          "GET",
          undefined,
          { Range: "bytes=0-43" },
        );
        assert.equal(range.status, 206);
        assert.deepEqual(
          Buffer.from(await range.arrayBuffer()),
          bytes.subarray(0, 44),
        );
        const suffix = await owner.raw(
          `/meetings/${id}/audio`,
          "GET",
          undefined,
          { Range: "bytes=-16" },
        );
        assert.equal(suffix.status, 206);
        assert.equal((await suffix.arrayBuffer()).byteLength, 16);
        assert.equal(
          (
            await owner.raw(`/meetings/${id}/audio`, "GET", undefined, {
              Range: "bytes=99999999-",
            })
          ).status,
          416,
        );
        assert.equal(
          (
            await owner.raw(`/meetings/${id}/audio`, "GET", undefined, {
              Range: "bytes=0-1,4-5",
            })
          ).status,
          416,
        );
        assert.equal(
          (await other.raw(`/meetings/${id}/audio`, "HEAD")).status,
          404,
        );
        assert.equal(
          (await other.json(`/meetings/${id}/audio`, "DELETE")).status,
          404,
        );
      },
    );
    await t.test(
      "saved recording is shared only with the same code",
      async () => {
        const newDevice = new Client();
        assert.equal(
          (await newDevice.json("/access/session", "POST", { code: ownerCode }))
            .status,
          200,
        );
        assert.equal(
          (await newDevice.json(`/meetings/${id}`)).data.meeting.audio.name,
          "test.wav",
        );
        assert.equal(
          (await newDevice.raw(`/meetings/${id}/audio`)).status,
          200,
        );
      },
    );
    await t.test("removes audio and returns to a deletable draft", async () => {
      assert.equal(
        (await owner.json(`/meetings/${id}/audio`, "DELETE")).status,
        204,
      );
      assert.equal(
        (await owner.json(`/meetings/${id}`)).data.meeting.audio,
        null,
      );
      assert.equal((await owner.raw(`/meetings/${id}/audio`)).status, 404);
      assert.equal((await owner.json(`/meetings/${id}`, "DELETE")).status, 204);
    });
    await t.test(
      "multi-part upload resumes confirmed parts and preserves final bytes",
      async () => {
        const large = wav(270);
        const meeting = await make();
        const started = await begin(meeting, large);
        const task = started.data.upload.id;
        await part(owner, meeting, task, 1, large.subarray(0, partSize));
        const resumed = (await begin(meeting, large)).data.upload;
        assert.equal(resumed.id, task);
        assert.equal(resumed.parts.length, 1);
        await part(owner, meeting, task, 2, large.subarray(partSize));
        assert.equal(
          (
            await owner.json(
              `/meetings/${meeting}/uploads/${task}/complete`,
              "POST",
              {},
            )
          ).status,
          200,
        );
        const saved = await owner.raw(`/meetings/${meeting}/audio`);
        const savedHash = createHash("sha256")
          .update(Buffer.from(await saved.arrayBuffer()))
          .digest("hex");
        assert.equal(
          savedHash,
          createHash("sha256").update(large).digest("hex"),
        );
        await owner.json(`/meetings/${meeting}/audio`, "DELETE");
      },
    );
    await t.test(
      "transfers a complete synthetic 90-minute WAV without corruption",
      async () => {
        const long = wav(5400, 8000),
          meeting = await make();
        const task = (
          await begin(meeting, long, "90-minute-transport.wav", 5400000)
        ).data.upload.id;
        for (let n = 1; n <= Math.ceil(long.length / partSize); n++)
          await part(
            owner,
            meeting,
            task,
            n,
            long.subarray(
              (n - 1) * partSize,
              Math.min(n * partSize, long.length),
            ),
          );
        const complete = await owner.json(
          `/meetings/${meeting}/uploads/${task}/complete`,
          "POST",
          {},
        );
        assert.equal(complete.status, 200);
        assert.equal(complete.data.meeting.audio.durationMs, 5400000);
        const response = await owner.raw(`/meetings/${meeting}/audio`);
        const hash = createHash("sha256");
        for await (const chunk of response.body) hash.update(chunk);
        assert.equal(
          hash.digest("hex"),
          createHash("sha256").update(long).digest("hex"),
        );
        await owner.json(`/meetings/${meeting}/audio`, "DELETE");
      },
    );
    await t.test(
      "cancel aborts partial upload and allows selecting a new file",
      async () => {
        const meeting = await make();
        const started = await begin(meeting, bytes);
        const task = started.data.upload.id;
        await part(owner, meeting, task, 1, bytes);
        assert.equal(
          (await owner.json(`/meetings/${meeting}/uploads/${task}`, "DELETE"))
            .status,
          204,
        );
        assert.equal(
          (await owner.json(`/meetings/${meeting}/upload`)).data.upload,
          null,
        );
        assert.equal(
          (await owner.json(`/meetings/${meeting}`)).data.meeting.status,
          "draft",
        );
        assert.equal(
          (
            await owner.json(
              `/meetings/${meeting}/uploads/${task}/parts/1/sign`,
              "POST",
              {},
            )
          ).status,
          404,
        );
      },
    );
    await t.test(
      "rejects spoofed audio content and can recover by cancelling",
      async () => {
        const meeting = await make(),
          invalid = Buffer.alloc(100, 65);
        const task = (await begin(meeting, invalid)).data.upload.id;
        await part(owner, meeting, task, 1, invalid);
        assert.equal(
          (
            await owner.json(
              `/meetings/${meeting}/uploads/${task}/complete`,
              "POST",
              {},
            )
          ).status,
          415,
        );
        assert.equal(
          (await owner.json(`/meetings/${meeting}/uploads/${task}`, "DELETE"))
            .status,
          204,
        );
        assert.equal(
          (await owner.json(`/meetings/${meeting}`)).data.meeting.audio,
          null,
        );
      },
    );
  } finally {
    for (const id of meetings) {
      const current = await owner.json(`/meetings/${id}`);
      if (current.status === 200) {
        if (current.data.meeting.audio)
          await owner.json(`/meetings/${id}/audio`, "DELETE");
        const task = (await owner.json(`/meetings/${id}/upload`)).data?.upload;
        if (task && task.state !== "ready")
          await owner.json(`/meetings/${id}/uploads/${task.id}`, "DELETE");
        await owner.json(`/meetings/${id}`, "DELETE");
      }
    }
    for (const id of users)
      execFileSync(
        "pnpm",
        [
          "exec",
          "wrangler",
          "d1",
          "execute",
          "meeting-assistant",
          "--local",
          "--command",
          `DELETE FROM users WHERE id = '${id}'`,
        ],
        { stdio: "pipe" },
      );
  }
});
