import { t } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Meeting } from "../../shared/schemas";
import { ApiError, errorMessage } from "../api";
import {
  audioApi,
  fileSource,
  probeFile,
  recordingSource,
  uploadAudio,
  type AudioSource,
} from "../audio/upload";
import { discardRecording, recordingsFor } from "../audio/drafts";
import { useRecorder } from "../audio/useRecorder";
import { Icon } from "./ui/Icon";
import { LiveAssistant } from './LiveAssistant';

const size = (value: number) => `${(value / 1024 / 1024).toFixed(1)} MiB`;
const duration = (value: number) =>
  `${Math.floor(value / 60000)
    .toString()
    .padStart(2, "0")}:${Math.floor((value / 1000) % 60)
    .toString()
    .padStart(2, "0")}`;
export function AudioPanel({
  meeting,
  userId,
  onChanged,
  onExpired,
  onBusy,
  onUploadProgress,
}: {
  meeting: Meeting;
  userId: string;
  onChanged: () => Promise<void>;
  onExpired: () => void;
  onBusy: (busy: boolean) => void;
  onUploadProgress: (id: string, progress: number | null) => void;
}) {
  const client = useQueryClient();
  const [source, setSource] = useState<AudioSource | null>(null);
  const [uploading, setUploading] = useState(false);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const uploadKey = ["audio-upload", userId, meeting.id];
  const recordingsKey = ["local-recordings", userId, meeting.id];
  const recordings = useQuery({
    queryKey: recordingsKey,
    queryFn: () => recordingsFor(userId, meeting.id),
    retry: false,
  });
  const active = useQuery({
    queryKey: uploadKey,
    queryFn: ({ signal }) => audioApi.active(meeting.id, signal),
    retry: false,
  });
  const recorder = useRecorder(userId, meeting.id, () => {
    void client.invalidateQueries({ queryKey: recordingsKey });
  });
  const busy = uploading || working || recorder.state !== "idle";
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      onUploadProgress(meeting.id, null);
    };
  }, [meeting.id, onUploadProgress]);
  useEffect(() => {
    if (!uploading) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);
  useEffect(() => {
    if (active.error instanceof ApiError && active.error.status === 401)
      onExpired();
  }, [active.error, onExpired]);
  function fail(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) onExpired();
    else setError(errorMessage(failure));
  }
  async function changed() {
    await client.invalidateQueries({ queryKey: uploadKey });
    await onChanged();
  }
  async function choose(file?: File) {
    if (!file) return;
    setError("");
    setInfo("");
    setSource(null);
    setWorking(true);
    try {
      const length = await probeFile(file);
      if (mounted.current) setSource(fileSource(file, length));
    } catch (failure) {
      if (mounted.current) fail(failure);
    } finally {
      if (mounted.current) setWorking(false);
    }
  }
  async function send() {
    if (!source || busy || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setUploading(true);
    setProgress(0);
    onUploadProgress(meeting.id, 0);
    setError("");
    setInfo("");
    try {
      await uploadAudio(
        meeting.id,
        source,
        abort.signal,
        (value) => {
          if (mounted.current) {
            setProgress(value);
            onUploadProgress(meeting.id, value);
          }
        },
        (upload) => client.setQueryData(uploadKey, { upload }),
      );
      if (source.recordingId) await discardRecording(source.recordingId);
      await client.invalidateQueries({ queryKey: recordingsKey });
      if (mounted.current) {
        setSource(null);
        setInfo(t("原始录音已保存，现在可以转写并生成纪要。"));
        await changed();
      }
    } catch (failure) {
      if (mounted.current) {
        if (abort.signal.aborted)
          setInfo(t("上传已暂停。保留了已确认分片，点击继续上传即可重试。"));
        else fail(failure);
      }
    } finally {
      controller.current = null;
      onUploadProgress(meeting.id, null);
      if (mounted.current) {
        setUploading(false);
        void client.invalidateQueries({ queryKey: uploadKey });
        void client.invalidateQueries({
          queryKey: ["meeting", userId, meeting.id],
        });
      }
    }
  }
  async function action(run: () => Promise<unknown>, message: string) {
    setWorking(true);
    setError("");
    setInfo("");
    try {
      await run();
      if (mounted.current) {
        setInfo(message);
        await changed();
      }
    } catch (failure) {
      if (mounted.current) fail(failure);
    } finally {
      if (mounted.current) setWorking(false);
    }
  }
  const task = active.data?.upload;
  return (
    <section
      className={`audio-panel ${meeting.audio ? "saved-audio-panel" : "audio-input-panel"}`}
      aria-label={t("会议录音输入与管理")}
    >
      {!meeting.audio && <h2 id="audio-title">{t("添加会议录音")}</h2>}
      {meeting.audio ? (
        <details className="recording-details" onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary>
            {t("录音文件信息")}
            {meeting.status === "queued" ? t("与管理") : ""}
          </summary>
          <div className="recording-details-content">
          <p className="audio-filename">{meeting.audio.name}</p>
          <p className="small muted">
            {size(meeting.audio.size)}
            {meeting.audio.durationMs
              ? ` · ${duration(meeting.audio.durationMs)}`
              : ""}{" "}
            {t("· 原始录音已保存")}
          </p>
          {meeting.status === "queued" &&
            (confirmRemove ? (
              <div
                className="delete-area"
                role="group"
                aria-label={t("确认移除录音")}
              >
                <p>
                  {t("确定移除这份录音？云端原文件将被删除，会议保留为草稿。")}
                </p>
                <div className="actions">
                  <button
                    className="danger"
                    disabled={busy}
                    onClick={() =>
                      void action(
                        () => audioApi.remove(meeting.id),
                        t("录音已移除。"),
                      )
                    }
                  >
                    {t("确认移除录音")}
                  </button>
                  <button
                    className="quiet"
                    disabled={busy}
                    onClick={() => setConfirmRemove(false)}
                  >
                    {t("取消")}
                  </button>
                </div>
              </div>
            ) : (
              <button
                className="quiet danger-text"
                disabled={busy}
                onClick={() => setConfirmRemove(true)}
              >
                {t("移除录音")}
              </button>
            ))}
          </div>
        </details>
      ) : (
        <>
          <p className="small muted">
            {t(
              "上传文件或直接录音。支持 MP3、PCM WAV、AAC M4A/MP4 和 WebM，最大 1 GiB。",
            )}
          </p>
          <div className="audio-entry-actions">
            <div className={`audio-file-control${busy ? " is-disabled" : ""}`}>
              <label htmlFor={`audio-file-${meeting.id}`}>
                <Icon name="upload" size={17} />
                {t("选择音频文件")}
              </label>
              <input
                id={`audio-file-${meeting.id}`}
                type="file"
                aria-label={t("选择音频文件")}
                accept=".mp3,.wav,.m4a,.mp4,.webm"
                disabled={busy}
                onChange={(event) => {
                  void choose(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </div>
          <div className="record-controls">
            {recorder.state === "recording" ? (
              <>
                <span className="recording-state" role="status">
                  {t("● 录音中")}
                  {duration(recorder.elapsed)}
                </span>
                <button className="danger" onClick={recorder.stop}>
                  {t("停止录音")}
                </button>
              </>
            ) : (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void recorder.start()}
              >
                <Icon name="mic" size={17} />
                {recorder.state === "requesting"
                  ? t("等待麦克风授权…")
                  : recorder.state === "stopping"
                    ? t("正在保存录音…")
                    : t("开始麦克风录音")}
              </button>
            )}
          </div>
          </div>
          <p className="small muted recording-hint">
            {t(
              "录音每秒暂存到当前浏览器；停止后在下方选择并上传。切换会议会停止录音并保留已暂存片段。其他设备只能访问已上传的录音。",
            )}
          </p>
          {recorder.error && (
            <p role="alert" className="error">
              {t(recorder.error)}
            </p>
          )}
          {recordings.error && (
            <p role="alert" className="error">
              {t(
                "浏览器本地存储不可用，暂存列表无法读取。上传已有文件仍可使用。",
              )}
            </p>
          )}
          {!!recordings.data?.length && (
            <div className="local-recordings">
              <h4>{t("本地暂存录音")}</h4>
              <ul>
                {recordings.data.map((recording) => (
                  <li key={recording.id}>
                    <span>{recording.name}</span>
                    <span className="small muted">
                      {size(recording.size)} · {duration(recording.durationMs)}
                      {recording.state !== "ready"
                        ? t(" · 异常中断，仅保留已写入片段")
                        : ""}
                    </span>
                    <div className="actions">
                      <button
                        className="secondary"
                        disabled={busy || recording.size < 44}
                        onClick={() => {
                          setSource(recordingSource(recording));
                          setError("");
                          setInfo(
                            recording.state === "ready"
                              ? ""
                              : t(
                                  "这段录音曾异常中断，内容可能不完整，上传后请回听确认。",
                                ),
                          );
                        }}
                      >
                        {t("使用此录音")}
                      </button>
                      <button
                        className="quiet"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              t(
                                "确定删除这份浏览器本地暂存录音？未上传的内容将无法恢复。",
                              ),
                            )
                          )
                            void discardRecording(recording.id)
                              .then(() => {
                                if (source?.recordingId === recording.id)
                                  setSource(null);
                                return client.invalidateQueries({
                                  queryKey: recordingsKey,
                                });
                              })
                              .catch(fail);
                        }}
                      >
                        {t("删除本地暂存")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {source && (
            <div className="selected-audio">
              <strong>{source.name}</strong>
              <p className="small muted">
                {size(source.size)}
                {source.durationMs ? ` · ${duration(source.durationMs)}` : ""}
              </p>
              <button
                className="primary"
                disabled={busy}
                onClick={() => void send()}
              >
                {task?.state === "uploading"
                  ? t("继续上传 / 重试")
                  : t("上传并保存录音")}
              </button>
            </div>
          )}
          {uploading && (
            <div role="status">
              <progress
                aria-label={t("音频上传进度")}
                value={progress}
                max={1}
              />
              <p className="small">
                {Math.round(progress * 100)}%
                {progress === 1 ? t(" · 正在确认保存…") : ""}
              </p>
              <button
                className="secondary"
                onClick={() => controller.current?.abort()}
              >
                {t("暂停上传")}
              </button>
            </div>
          )}
          {task && !["ready", "removing"].includes(task.state) && (
            <div className="upload-recovery">
              <p className="small">
                {t("待完成上传：")}
                {task.name}
                {t("· 已确认")}
                {task.parts.length}{" "}
                {t("个分片。刷新后重新选择同一文件可继续。")}
              </p>
              {task.state === "finalizing" && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    void action(
                      () => audioApi.complete(meeting.id, task.id),
                      t("录音已保存。"),
                    )
                  }
                >
                  {t("重试确认保存")}
                </button>
              )}
              <button
                className="quiet danger-text"
                disabled={busy || task.state === "finalizing"}
                onClick={() =>
                  void action(
                    () => audioApi.cancel(meeting.id, task.id),
                    t("上传已取消，原文件和本地暂存仍保留。"),
                  )
                }
              >
                {t("取消未完成上传")}
              </button>
            </div>
          )}
          {active.error && (
            <p className="error" role="alert">
              {errorMessage(active.error)}{" "}
              <button className="quiet" onClick={() => void active.refetch()}>
                {t("重新读取上传状态")}
              </button>
            </p>
          )}
        </>
      )}
      <LiveAssistant meetingId={meeting.id} stream={recorder.stream} muteMicrophone={recorder.setMicrophoneMuted} onExpired={onExpired} />
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}
      {info && (
        <p className="small" role="status">
          {t(info)}
        </p>
      )}
    </section>
  );
}
