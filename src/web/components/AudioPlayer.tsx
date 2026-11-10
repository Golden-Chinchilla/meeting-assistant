import { t } from "../i18n";
import { useState, type RefObject } from "react";
import type { Meeting } from "../../shared/schemas";
import { Icon } from "./ui/Icon";
export const playbackTime = (seconds: number) => {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
};
export function AudioPlayer({
  meeting,
  audioRef,
}: {
  meeting: Meeting;
  audioRef: RefObject<HTMLAudioElement | null>;
}) {
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState((meeting.audio?.durationMs ?? 0) / 1000);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState("1");
  const [error, setError] = useState("");
  async function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
      setError("");
    } catch (error) {
      if (
        error instanceof DOMException &&
        error.name === "AbortError" &&
        audio.paused
      )
        return;
      setError(t("暂时无法播放，请检查网络后重试，或下载原始录音。"));
    }
  }
  return (
    <div className="audio-dock" role="region" aria-label={t("会议录音播放器")}>
      <audio
        ref={audioRef}
        id={`player-${meeting.id}`}
        src={`/api/meetings/${meeting.id}/audio`}
        preload="metadata"
        onLoadedMetadata={(event) => {
          if (Number.isFinite(event.currentTarget.duration))
            setLength(event.currentTarget.duration);
          setError("");
        }}
        onDurationChange={(event) => {
          const value = event.currentTarget.duration;
          if (Number.isFinite(value) && value > 0) setLength(value);
        }}
        onTimeUpdate={(event) => {
          setTime(event.currentTarget.currentTime);
        }}
        onSeeked={(event) => setTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setPlaying(false);
          setError(t("录音暂时无法播放，请刷新或下载原始文件。"));
        }}
      />
      <button
        className="player-toggle"
        aria-label={playing ? t("暂停录音") : t("播放录音")}
        onClick={() => void toggle()}
      >
        <Icon name={playing ? "pause" : "play"} size={22} />
      </button>
      <div className="player-label">
        <strong>{t("会议原始录音")}</strong>
        <span title={meeting.audio?.name}>{meeting.audio?.name}</span>
      </div>
      <span className="player-time">
        {playbackTime(time)}{" "}
        <span>/ {length ? playbackTime(length) : t("未知时长")}</span>
      </span>
      <input
        className="player-progress"
        aria-label={t("录音播放进度")}
        type="range"
        min="0"
        max={length || 1}
        step="0.1"
        disabled={!length}
        value={length ? Math.min(time, length) : 0}
        style={
          {
            "--progress": `${length ? (time / length) * 100 : 0}%`,
          } as import("react").CSSProperties
        }
        onChange={(event) => {
          const next = Number(event.target.value);
          setTime(next);
          if (audioRef.current) audioRef.current.currentTime = next;
        }}
      />
      <div className="player-volume">
        <Icon name="volume" />
        <input
          aria-label={t("录音音量")}
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={volume}
          onChange={(event) => {
            const next = Number(event.target.value);
            setVolume(next);
            if (audioRef.current) audioRef.current.volume = next;
          }}
        />
      </div>
      <select
        aria-label={t("播放速度")}
        value={rate}
        onChange={(event) => {
          setRate(event.target.value);
          if (audioRef.current)
            audioRef.current.playbackRate = Number(event.target.value);
        }}
      >
        {["0.75", "1", "1.25", "1.5", "2"].map((value) => (
          <option key={value} value={value}>
            {value}×
          </option>
        ))}
      </select>
      {error && (
        <p className="player-error" role="alert">
          {t(error)}{" "}
          <a
            href={`/api/meetings/${meeting.id}/audio`}
            download={meeting.audio?.name}
          >
            {t("下载录音")}
          </a>
        </p>
      )}
    </div>
  );
}
