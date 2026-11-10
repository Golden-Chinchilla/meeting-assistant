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
      <div className="access-story">
        <p className="brand">
          <Icon name="wave" size={27} />
          Meeting Assistant
        </p>
        <h1>
          每一场讨论，
          <br />
          都有迹可循。
        </h1>
        <p className="intro">
          用一个访问码，保存和找回你的会议。
          <br />
          无需邮箱，在另一台设备也能继续。
        </p>
        <p className="access-feature">
          <Icon name="key" size={17} />
          一个访问码，找回所有会议记录
        </p>
        <p className="access-feature">
          <Icon name="quote" size={17} />
          从双语纪要，回到每一句原话
        </p>
      </div>
      <section className="panel access-panel" aria-labelledby="access-title">
        <h2 id="access-title">输入访问码</h2>
        <p className="muted">已有访问码？输入后即可找回历史会议。</p>
        <form onSubmit={submit}>
          <label htmlFor="access-code">访问码</label>
          <input
            id="access-code"
            name="accessCode"
            autoComplete="off"
            spellCheck={false}
            placeholder="粘贴你的访问码"
            maxLength={80}
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
            disabled={busy}
          />
          <button className="primary full" disabled={busy}>
            {enter.isPending ? "正在打开…" : "打开会议空间"}
          </button>
        </form>
        <div className="divider">第一次使用</div>
        <button
          className="secondary full"
          disabled={busy}
          onClick={() => {
            enter.reset();
            create.mutate();
          }}
        >
          {create.isPending ? "正在生成…" : "生成我的访问码"}
        </button>
        <p className="small muted">
          访问码相当于钥匙，请妥善保存。丢失后无法找回，也不要分享给无关人员。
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
      <section className="panel" aria-labelledby="save-title">
        <p className="eyebrow">会议空间已创建</p>
        <h1 id="save-title">先保存你的访问码</h1>
        <p className="muted">
          只在此处展示一次。在其他设备输入同一码，即可打开相同历史。
        </p>
        <label htmlFor="new-code">你的访问码</label>
        <input
          className="code-display"
          id="new-code"
          readOnly
          value={code}
          onFocus={(event) => event.target.select()}
        />
        <button className="secondary" onClick={() => void copy()}>
          {copied ? "已复制" : "复制访问码"}
        </button>
        <p className="small" role="status">
          {copyFailed
            ? "无法自动复制，请选中上方访问码手动保存。"
            : "请存到自己的密码管理器或安全位置。"}
        </p>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={saved}
            onChange={(event) => setSaved(event.target.checked)}
          />
          我已妥善保存访问码
        </label>
        <button className="primary full" disabled={!saved} onClick={onContinue}>
          进入会议空间
        </button>
      </section>
    </main>
  );
}
