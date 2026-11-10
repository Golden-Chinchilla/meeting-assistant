import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { SpeakerName } from "../../shared/speakers";
import { request, errorMessage, ApiError } from "../api";
import { t } from "../i18n";
import { Dialog } from "./ui/Dialog";
export function SpeakerNameEditor({ meetingId, item, onSaved, onClose, onExpired }: {
  meetingId: string; item: SpeakerName; onSaved: () => Promise<unknown>;
  onClose: () => void; onExpired: () => void;
}) {
  const [name, setName] = useState(item.name ?? "");
  const save = useMutation({
    mutationFn: () => request(`/meetings/${meetingId}/speakers/${encodeURIComponent(item.speaker)}`, {
      method: "PATCH", body: JSON.stringify({ name, expectedVersion: item.version }),
    }),
    onSuccess: async () => { await onSaved(); onClose(); },
    onError: async error => {
      if (error instanceof ApiError && error.status === 401) onExpired();
      if (error instanceof ApiError && error.status === 409) await onSaved();
    },
  });
  return <Dialog title={t("修改说话人名称")} busy={save.isPending} onClose={onClose}>
    <p>{t("本场会议内所有对应标签将统一更新。清空名称可恢复原编号。")}</p>
    <form onSubmit={event => { event.preventDefault(); save.mutate(); }}>
      <label htmlFor="speaker-display-name">{t("说话人")} {item.speaker}</label>
      <input id="speaker-display-name" value={name} maxLength={80} autoFocus
        onChange={event => setName(event.target.value)} disabled={save.isPending} />
      {save.error && <p className="error" role="alert">{errorMessage(save.error)}
        {save.error instanceof ApiError && save.error.status === 409 && t("请关闭后重新打开，核对最新名称。")}</p>}
      <div className="dialog-actions">
        <button type="button" className="quiet" disabled={save.isPending} onClick={onClose}>{t("取消")}</button>
        <button className="primary" disabled={save.isPending}>{save.isPending ? t("保存中…") : t("保存名称")}</button>
      </div>
    </form>
  </Dialog>;
}
