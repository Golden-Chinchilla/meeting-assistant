import { LanguageSwitch } from "./ui/LanguageSwitch";
import { t } from "../i18n";
import { useState, type SubmitEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, errorMessage } from "../api";
import { Icon } from "./ui/Icon";
import type { Session } from "../../shared/schemas";

export function AccessScreen({
  onEnter,
}: {
  onEnter: (session: Session, code?: string) => void;
}) {
  const [code, setCode] = useState("");
  const enter = useMutation({
    mutationFn: api.enter,
    onSuccess: (session) => onEnter(session),
  });
  const create = useMutation({
    mutationFn: api.createAccess,
    onSuccess: (result) => onEnter({ user: result.user }, result.accessCode),
  });
  const busy = enter.isPending || create.isPending;
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    create.reset();
    enter.mutate(code);
  }
  return (
    <main className="access-layout">
      <div className="access-language">
        <LanguageSwitch />
      </div>
      <div className="access-story">
        <p className="brand">
          <Icon name="wave" size={27} />
          Meeting Assistant
        </p>
        <h1>
          {t("每一场讨论，")}
          <br />
          {t("都有迹可循。")}
        </h1>
        <p className="intro">
          {t("用一个访问码，保存和找回你的会议。")}
          <br />
          {t("无需邮箱，在另一台设备也能继续。")}
        </p>
        <p className="access-feature">
          <Icon name="key" size={17} />
          {t("一个访问码，找回所有会议记录")}
        </p>
        <p className="access-feature">
          <Icon name="quote" size={17} />
          {t("从双语纪要，回到每一句原话")}
        </p>
      </div>
      <section className="panel access-panel" aria-labelledby="access-title">
        <h2 id="access-title">{t("输入访问码")}</h2>
        <p className="muted">{t("已有访问码？输入后即可找回历史会议。")}</p>
        <form onSubmit={submit}>
          <label htmlFor="access-code">{t("访问码")}</label>
          <input
            id="access-code"
            name="accessCode"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("粘贴你的访问码")}
            maxLength={80}
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
            disabled={busy}
          />
          <button className="primary full" disabled={busy}>
            {enter.isPending ? t("正在打开…") : t("打开会议空间")}
          </button>
        </form>
        <div className="divider">{t("第一次使用")}</div>
        <button
          className="secondary full"
          disabled={busy}
          onClick={() => {
            enter.reset();
            create.mutate();
          }}
        >
          {create.isPending ? t("正在生成…") : t("生成我的访问码")}
        </button>
        <p className="small muted">
          {t(
            "访问码相当于钥匙，请妥善保存。丢失后无法找回，也不要分享给无关人员。",
          )}
        </p>
        {(enter.error || create.error) && (
          <p role="alert" className="error">
            {errorMessage(enter.error || create.error)}
          </p>
        )}
      </section>
    </main>
  );
}

export function SaveAccessCode({
  code,
  onContinue,
}: {
  code: string;
  onContinue: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
    }
  }
  return (
    <main className="save-layout">
      <div className="access-language">
        <LanguageSwitch />
      </div>
      <section className="panel" aria-labelledby="save-title">
        <p className="eyebrow">{t("会议空间已创建")}</p>
        <h1 id="save-title">{t("先保存你的访问码")}</h1>
        <p className="muted">
          {t("只在此处展示一次。在其他设备输入同一码，即可打开相同历史。")}
        </p>
        <label htmlFor="new-code">{t("你的访问码")}</label>
        <input
          className="code-display"
          id="new-code"
          readOnly
          value={code}
          onFocus={(event) => event.target.select()}
        />
        <button className="secondary" onClick={() => void copy()}>
          {copied ? t("已复制") : t("复制访问码")}
        </button>
        <p className="small" role="status">
          {copyFailed
            ? t("无法自动复制，请选中上方访问码手动保存。")
            : t("请存到自己的密码管理器或安全位置。")}
        </p>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={saved}
            onChange={(event) => setSaved(event.target.checked)}
          />
          {t("我已妥善保存访问码")}
        </label>
        <button className="primary full" disabled={!saved} onClick={onContinue}>
          {t("进入会议空间")}
        </button>
      </section>
    </main>
  );
}
