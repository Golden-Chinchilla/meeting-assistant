import { t } from "../i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_AUDIO_SIZE } from "../../shared/audio";
import {
  appendChunk,
  createRecording,
  finishRecording,
  type Recording,
} from "./drafts";

export function useRecorder(
  userId: string,
  meetingId: string,
  onReady: () => void,
) {
  const [state, setState] = useState<
    "idle" | "requesting" | "recording" | "stopping"
  >("idle");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const mounted = useRef(true);
  const ready = useRef(onReady);
  ready.current = onReady;
  const active = useRef<{ recorder: MediaRecorder; stream: MediaStream; stop: () => void } | null>(
    null,
  );
  const pending = useRef(false);
  const microphoneMuted = useRef(false);
  const stop = useCallback(() => active.current?.stop(), []);
  const setMicrophoneMuted = useCallback((muted: boolean) => {
    microphoneMuted.current = muted;
    active.current?.stream.getAudioTracks().forEach(track => { track.enabled = !muted; });
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.stop();
    };
  }, []);
  useEffect(() => {
    if (state !== "recording") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);
  async function start() {
    if (active.current || pending.current) return;
    pending.current = true;
    setError("");
    setState("requesting");
    setElapsed(0);
    let stream: MediaStream | undefined;
    let release = () => {};
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      if (
        !window.isSecureContext ||
        !navigator.mediaDevices?.getUserMedia ||
        !window.MediaRecorder
      )
        throw new Error(
          t(
            "此浏览器不支持录音，请在 HTTPS 或 localhost 下使用支持录音的浏览器。",
          ),
        );
      if (
        import.meta.env.DEV &&
        ["localhost", "127.0.0.1"].includes(location.hostname) &&
        new URLSearchParams(location.search).get("syntheticMic") === "1"
      ) {
        const synthetic = (await import("./test-tone")).testMicrophone();
        stream = synthetic.stream;
        release = synthetic.release;
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ audio: {
          echoCancellation: true, noiseSuppression: true, autoGainControl: true,
        } });
      }
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        release();
        return;
      }
      const mime = [
        "audio/webm;codecs=opus",
        "audio/mp4;codecs=mp4a.40.2",
        "audio/webm",
        "audio/mp4",
      ].find((type) => MediaRecorder.isTypeSupported(type));
      if (!mime)
        throw new Error(
          t("当前浏览器没有可用的 WebM/MP4 录音编码，请上传已有音频。"),
        );
      const recorder = new MediaRecorder(stream, {
        mimeType: mime,
        audioBitsPerSecond: 64000,
      });
      const id = crypto.randomUUID();
      const started = Date.now();
      const recording: Recording = {
        id,
        userId,
        meetingId,
        name: t("录音-{v0}.{v1}", {
          v0: new Date().toISOString().replaceAll(":", "-"),
          v1: mime.includes("webm") ? "webm" : "m4a",
        }),
        mime: mime.split(";")[0]!,
        createdAt: started,
        durationMs: 0,
        size: 0,
        state: "recording",
      };
      await createRecording(recording);
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        release();
        await finishRecording(id, "interrupted", 0);
        return;
      }
      let queue = Promise.resolve();
      let index = 0;
      let bytes = 0;
      let failed = false;
      const fail = (message: string) => {
        failed = true;
        if (mounted.current) setError(message);
        if (recorder.state !== "inactive") recorder.stop();
      };
      recorder.ondataavailable = (event) => {
        if (!event.data.size) return;
        bytes += event.data.size;
        if (bytes > MAX_AUDIO_SIZE) {
          fail(t("录音达到 1 GiB 限制，已停止。请检查已保存的片段。"));
          return;
        }
        const chunkIndex = index++;
        queue = queue
          .then(() =>
            appendChunk(id, chunkIndex, event.data, Date.now() - started),
          )
          .catch(() => {
            fail(
              t("本地存储空间不足或不可用，录音已停止；请检查已保存的片段。"),
            );
          });
      };
      recorder.onerror = () =>
        fail(t("录音设备出现错误，已停止；请检查已保存的片段。"));
      recorder.onstop = () => {
        clearInterval(timer);
        stream?.getTracks().forEach((track) => track.stop());
        release();
        active.current = null;
        if (mounted.current) { setStream(null); setState("stopping"); }
        void queue
          .then(() =>
            finishRecording(
              id,
              failed ? "interrupted" : "ready",
              Date.now() - started,
            ),
          )
          .catch(() => {
            if (mounted.current)
              setError(t("保存录音状态失败，请刷新检查本地暂存。"));
          })
          .finally(() => {
            if (mounted.current) {
              setState("idle");
              ready.current();
            }
          });
      };
      active.current = {
        recorder,
        stream,
        stop: () => {
          if (recorder.state !== "inactive") recorder.stop();
        },
      };
      for (const track of stream.getAudioTracks())
        track.onended = () => {
          if (recorder.state !== "inactive")
            fail(t("麦克风连接已断开，录音已停止。"));
        };
      stream.getAudioTracks().forEach(track => { track.enabled = !microphoneMuted.current; });
      recorder.start(1000);
      if (mounted.current) { setStream(stream); setState("recording"); }
      timer = setInterval(() => {
        if (mounted.current) setElapsed(Date.now() - started);
      }, 1000);
    } catch (failure) {
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      release();
      active.current = null;
      if (mounted.current) {
        setState("idle");
        setStream(null);
        setError(
          failure instanceof DOMException && failure.name === "NotAllowedError"
            ? t("麦克风权限被拒绝，请在浏览器设置中允许后重试。")
            : failure instanceof Error
              ? failure.message
              : t("无法启动录音。"),
        );
      }
    } finally {
      pending.current = false;
    }
  }
  return { state, elapsed, error, stream, setMicrophoneMuted, start, stop };
}
