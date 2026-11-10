import { t } from "../i18n";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  partTargetSchema,
  uploadResponseSchema,
  PART_SIZE,
  audioType,
  MAX_AUDIO_SIZE,
  type Upload,
} from "../../shared/audio";
import { meetingResponseSchema } from "../../shared/schemas";
import { api, ApiError, json, request } from "../api";
import { readRecording, type Recording } from "./drafts";

export interface AudioSource {
  name: string;
  size: number;
  mime: string;
  durationMs: number | null;
  recordingId?: string;
  read: (start: number, end: number) => Promise<Blob>;
}
export function fileSource(file: File, durationMs: number | null): AudioSource {
  return {
    name: file.name,
    size: file.size,
    mime: audioType(file.name)!,
    durationMs,
    read: async (start, end) => file.slice(start, end),
  };
}
export function recordingSource(recording: Recording): AudioSource {
  return {
    ...recording,
    recordingId: recording.id,
    read: (start, end) => readRecording(recording.id, start, end),
  };
}
export async function fingerprint(source: AudioSource, signal?: AbortSignal) {
  const hash = sha256.create();
  for (let offset = 0; offset < source.size; offset += PART_SIZE) {
    signal?.throwIfAborted();
    const chunk = await source.read(
      offset,
      Math.min(offset + PART_SIZE, source.size),
    );
    hash.update(new Uint8Array(await chunk.arrayBuffer()));
  }
  return [...hash.digest()]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
export const audioApi = {
  active: (meetingId: string, signal?: AbortSignal) =>
    json(`/meetings/${meetingId}/upload`, uploadResponseSchema, { signal }),
  start: (
    meetingId: string,
    source: AudioSource,
    hash: string,
    signal?: AbortSignal,
  ) =>
    json(`/meetings/${meetingId}/upload`, uploadResponseSchema, {
      method: "POST",
      signal,
      body: JSON.stringify({
        name: source.name,
        size: source.size,
        durationMs: source.durationMs,
        fingerprint: hash,
      }),
    }),
  complete: (meetingId: string, uploadId: string, signal?: AbortSignal) =>
    json(
      `/meetings/${meetingId}/uploads/${uploadId}/complete`,
      meetingResponseSchema,
      { method: "POST", body: "{}", signal },
    ),
  cancel: (meetingId: string, uploadId: string) =>
    request(`/meetings/${meetingId}/uploads/${uploadId}`, { method: "DELETE" }),
  remove: (meetingId: string) =>
    request(`/meetings/${meetingId}/audio`, { method: "DELETE" }),
};
function transfer(
  url: string,
  blob: Blob,
  direct: boolean,
  signal: AbortSignal,
  onProgress: (loaded: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const cleanup = () => signal.removeEventListener("abort", abort);
    xhr.open("PUT", url);
    xhr.timeout = 120_000;
    xhr.withCredentials = !direct;
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onerror = () => {
      cleanup();
      reject(new ApiError(0, t("分片上传失败，请检查网络后重试。")));
    };
    xhr.ontimeout = () => {
      cleanup();
      reject(new ApiError(0, t("分片上传超时，可以重试。")));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new DOMException("Upload paused", "AbortError"));
    };
    xhr.onload = () => {
      cleanup();
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          new ApiError(
            xhr.status,
            t("分片上传未成功，请重试；持续失败请检查存储权限。"),
          ),
        );
        return;
      }
      const etag = direct
        ? xhr.getResponseHeader("ETag")?.replaceAll('"', "")
        : (() => {
            try {
              return (JSON.parse(xhr.responseText) as { etag: string }).etag;
            } catch {
              return null;
            }
          })();
      if (!etag) {
        reject(
          new ApiError(0, t("未收到上传回执，请检查 R2 CORS 是否暴露 ETag。")),
        );
        return;
      }
      resolve(etag);
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      cleanup();
      reject(new DOMException("Upload paused", "AbortError"));
      return;
    }
    xhr.send(blob);
  });
}
export async function uploadAudio(
  meetingId: string,
  source: AudioSource,
  signal: AbortSignal,
  onProgress: (value: number) => void,
  onTask: (upload: Upload) => void,
) {
  if (
    !audioType(source.name) ||
    source.size > MAX_AUDIO_SIZE ||
    source.size < 44
  )
    throw new ApiError(400, t("音频格式不支持、文件为空或超过 1 GiB。"));
  const hash = await fingerprint(source, signal);
  const started = await audioApi.start(meetingId, source, hash, signal);
  const task = started.upload;
  if (!task) throw new ApiError(0, t("未创建上传任务，请重试。"));
  onTask(task);
  if (task.state === "ready") return api.detail(meetingId, signal);
  if (task.state === "finalizing")
    return audioApi.complete(meetingId, task.id, signal);
  if (task.state !== "uploading")
    throw new ApiError(409, t("请先取消旧上传任务，再重试。"));
  const completed = new Map(
    task.parts.map((part) => [part.partNumber, part.etag]),
  );
  const count = Math.ceil(source.size / PART_SIZE);
  let sent = task.parts.reduce(
    (sum, part) =>
      sum +
      Math.min(PART_SIZE, source.size - (part.partNumber - 1) * PART_SIZE),
    0,
  );
  onProgress(sent / source.size);
  for (let part = 1; part <= count; part++) {
    if (completed.has(part)) continue;
    const start = (part - 1) * PART_SIZE;
    const blob = await source.read(
      start,
      Math.min(start + PART_SIZE, source.size),
    );
    let etag = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      try {
        const target = await json(
          `/meetings/${meetingId}/uploads/${task.id}/parts/${part}/sign`,
          partTargetSchema,
          { method: "POST", body: "{}", signal },
        );
        etag = await transfer(
          target.url,
          blob,
          target.direct,
          signal,
          (loaded) => onProgress(Math.min(1, (sent + loaded) / source.size)),
        );
        await request(
          `/meetings/${meetingId}/uploads/${task.id}/parts/${part}/receipt`,
          { method: "POST", body: JSON.stringify({ etag }), signal },
        );
        break;
      } catch (error) {
        if (
          signal.aborted ||
          (error instanceof ApiError &&
            [401, 403, 404, 409].includes(error.status)) ||
          attempt === 2
        )
          throw error;
        onProgress(sent / source.size);
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => {
              signal.removeEventListener("abort", stop);
              resolve();
            },
            500 * (attempt + 1),
          );
          function stop() {
            clearTimeout(timer);
            reject(new DOMException("Upload paused", "AbortError"));
          }
          signal.addEventListener("abort", stop, { once: true });
        });
      }
    }
    sent += blob.size;
    onProgress(sent / source.size);
  }
  return audioApi.complete(meetingId, task.id, signal);
}

export async function probeFile(file: File) {
  if (!audioType(file.name) || file.size < 44 || file.size > MAX_AUDIO_SIZE)
    throw new ApiError(
      400,
      t("支持 MP3、WAV、M4A、MP4 音频、WebM，文件不能超过 1 GiB。"),
    );
  const url = URL.createObjectURL(file);
  const audio = document.createElement("video");
  try {
    audio.preload = "metadata";
    audio.src = url;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () =>
          reject(
            new ApiError(
              400,
              t("无法读取音频信息，请确认文件有效并可在此浏览器播放。"),
            ),
          ),
        15000,
      );
      audio.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      audio.onerror = () => {
        clearTimeout(timer);
        reject(
          new ApiError(
            400,
            t("此文件无法在当前浏览器播放，请使用 MP3、PCM WAV 或 AAC 音频。"),
          ),
        );
      };
    });
    if (audio.videoWidth > 0 || audio.videoHeight > 0)
      throw new ApiError(400, t("目前仅支持音频文件，请先提取视频中的音轨。"));
    if (audio.duration === Infinity && audioType(file.name) === "audio/webm")
      return null;
    if (
      !Number.isFinite(audio.duration) ||
      audio.duration <= 0 ||
      audio.duration > 24 * 3600
    )
      throw new ApiError(
        400,
        t("无法确认有效音频时长，请转换为标准 MP3 或 WAV 后重试。"),
      );
    return Math.round(audio.duration * 1000);
  } finally {
    audio.removeAttribute("src");
    audio.load();
    URL.revokeObjectURL(url);
  }
}
