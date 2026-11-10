import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { SpeakerName, SegmentSpeakerName } from "../../shared/speakers";
import { request, errorMessage, ApiError } from "../api";
import { t } from "../i18n";
import { Dialog } from "./ui/Dialog";
export function SpeakerNameEditor({ meetingId, item, segmentId, override, onSaved, onClose, onExpired }: {
  meetingId: string; item: SpeakerName; segmentId: number; override?: SegmentSpeakerName; onSaved: () => Promise<unknown>;
  onClose: () => void; onExpired: () => void;
}) {
  const [scope, setScope] = useState<"segment" | "all">("segment");
  const [drafts, setDrafts] = useState({ segment: override?.name ?? item.name ?? "", all: item.name ?? "" });
  const name = drafts[scope];
  const save = useMutation({
    mutationFn: () => request(scope === "segment"
      ? `/meetings/${meetingId}/segments/${segmentId}/speaker-name`
      : `/meetings/${meetingId}/speakers/${encodeURIComponent(item.speaker)}`, {
      method: "PATCH", body: JSON.stringify({ name, expectedVersion: scope === "segment" ? override?.version ?? 0 : item.version }),
    }),
    onSuccess: async () => { await onSaved(); onClose(); },
    onError: async error => {
      if (error instanceof ApiError && error.status === 401) onExpired();
      if (error instanceof ApiError && error.status === 409) await onSaved();
    },
  });
  return <Dialog title={t("修改说话人名称")} busy={save.isPending} onClose={onClose}>
    <p>{scope === "segment" ? t("仅修改这段发言，不影响其他段落。清空后沿用整组名称。")
      : t("更新同编号标签；单独修改过的段落保留自己的名称。清空后恢复原编号。")}</p>
    <form onSubmit={event => { event.preventDefault(); save.mutate(); }}>
      <fieldset className="speaker-edit-scope" disabled={save.isPending}>
        <legend>{t("修改范围")}</legend>
        <label><input type="radio" name="speaker-scope" value="segment" checked={scope === "segment"} onChange={() => { setScope("segment"); save.reset(); }} />
          {t("仅这段发言 {v0}", { v0: segmentId + 1 })}</label>
        <label><input type="radio" name="speaker-scope" value="all" checked={scope === "all"} onChange={() => { setScope("all"); save.reset(); }} />
          {t("所有说话人 {v0}", { v0: item.speaker })}</label>
      </fieldset>
      <label htmlFor="speaker-display-name">{t("说话人")} {item.speaker}</label>
      <input id="speaker-display-name" value={name} maxLength={80} autoFocus
        placeholder={scope === "segment" ? item.name || `${t("说话人")} ${item.speaker}` : undefined}
        onChange={event => setDrafts(previous => ({ ...previous, [scope]: event.target.value }))} disabled={save.isPending} />
      {save.error && <p className="error" role="alert">{errorMessage(save.error)}
        {save.error instanceof ApiError && save.error.status === 409 && t("请关闭后重新打开，核对最新名称。")}</p>}
      <div className="dialog-actions">
        <button type="button" className="quiet" disabled={save.isPending} onClick={onClose}>{t("取消")}</button>
        <button className="primary" disabled={save.isPending}>{save.isPending ? t("保存中…") : t("保存名称")}</button>
      </div>
    </form>
  </Dialog>;
}
