# 环境变量与密钥清单

当前访问码/历史使用 D1 绑定，音频使用 R2。R2 签名凭据已接入并验证；AI 字段已配置并完成真实语音、纪要和编辑翻译调用。下面列出完整核心功能配置契约。

## 需要用户配置的四个凭据字段

| 字段 | 用途 | 来源 |
| --- | --- | --- |
| AI_GATEWAY_API_KEY | 纪要和双语翻译的统一模型网关鉴权 | Vercel AI Gateway API Keys |
| ASSEMBLYAI_API_KEY | 异步语音转写、说话人分离 | AssemblyAI Dashboard API Key |
| R2_ACCESS_KEY_ID | 为浏览器上传及私有录音读取生成 S3 签名 | Cloudflare R2 API Tokens 返回的 Access Key ID |
| R2_SECRET_ACCESS_KEY | 同上配套密钥 | 同一个 R2 Token 返回的 Secret Access Key |

R2 凭据选 Object Read & Write，并只授权 `meeting-assistant-recordings`；不要使用全账号 Admin 权限。S3 使用返回的 Access Key ID / Secret Access Key，不是 Token value。不需要 AWS 账号。Worker 原生 R2 绑定读写本身不需要这对凭据，但本项目的 S3 签名直传方案需要，使用 aws4fetch 签名。

Gateway 使用其托管模型计费/额度时，不需要额外配置 OPENAI_API_KEY。若以后使用 BYOK，则在 Gateway 配置对应提供商凭据，不能拿 OpenAI Key 直接替代 Gateway Key。两个 AI 账号需具有相应模型可用额度。

## 非密钥配置（本地已给默认值）

| 字段 | 默认/当前值 | 说明 |
| --- | --- | --- |
| APP_ENV | development（本地） / production（线上） | 环境标记 |
| ALLOW_LOCAL_PROCESSING | false（本地） | 显式开启本地短样本付费转写与纪要验收；仅开发环境，64 MiB 以下；常规测试关闭 |
| ALLOW_LOCAL_TRANSLATION | false（本地） | 显式开启本地付费编辑翻译；自动测试保持关闭，生产无需此项 |
| AI_GATEWAY_MODEL | openai/gpt-6.1-terra | 纪要与翻译默认模型 |
| ASSEMBLYAI_SPEECH_MODEL | universal-3-5-pro | 转写默认模型 |
| R2_ACCOUNT_ID | 43c7ebd0fad24becd2be46bae1961b55 | R2 S3 endpoint 使用的账号 ID |
| R2_BUCKET_NAME | meeting-assistant-recordings | 私有录音桶 |

APP_ENV 和 AI_GATEWAY_MODEL 已在生产 wrangler vars 中；R2_ACCOUNT_ID 和 R2_BUCKET_NAME 也已写入生产 vars，ASSEMBLYAI_SPEECH_MODEL 也已配置。本地新增字段均已补入 `.dev.vars`，不覆盖已有值。

## 已绑定资源，不作为密钥填写

- DB：D1 绑定，数据库与 ID 在 wrangler.jsonc；无需 DATABASE_URL 或数据库密码。
- RECORDINGS：R2 原生绑定；与上述签名用的 S3 凭据用途不同。
- MEETING_PROCESSING：已通过 Wrangler 绑定 meeting-processing Workflow；无需工作流 API Key。
- NOTE_TRANSLATION：逐条翻译 Workflow 绑定，名称 note-translation；无需额外密钥。
- 会话令牌和访问码由服务端随机生成并存摘要；当前不使用 JWT，无需 JWT_SECRET 或 SESSION_SECRET。
- GitHub 和 Wrangler 已登录；本地发布无需在 .dev.vars 再填 GitHub Token 或 Cloudflare 全局 API Key。
- 未来若接入 CI/CD，才在 CI Secrets 单独配置 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID；当前不需要。
- 本地会中助手复用 AssemblyAI / AI Gateway 密钥，不需要新的 TTS 或唤醒词密钥；实时转写和语音合成会另行计费。

## 本地与线上

本地默认与线上部署的 `AI_GATEWAY_MODEL` 均已设为 `openai/gpt-6.1-terra`，已读取云端发布版本核对。真实文本验收见 [处理文档](processing.md)。不需要新增 OpenAI Key，继续使用已有服务端 AI_GATEWAY_API_KEY。

本地在已忽略的 `.dev.vars` 填值，不发到聊天，也不填进 `.dev.vars.example`。修改后重启开发服务。

线上并不会自动读取本地 `.dev.vars`。可以在 Cloudflare Workers 设置中添加 Secret，或用以下交互命令分别填写：

```bash
pnpm exec wrangler secret put AI_GATEWAY_API_KEY
pnpm exec wrangler secret put ASSEMBLYAI_API_KEY
pnpm exec wrangler secret put R2_ACCESS_KEY_ID
pnpm exec wrangler secret put R2_SECRET_ACCESS_KEY
```

非密钥使用 Wrangler vars。不要把以上凭据改成 VITE_ 前缀暴露给浏览器。填写后只检查是否配置和调用结果，不输出真实值。

## 官方参考

- [Vercel Gateway 鉴权](https://vercel.com/docs/ai-gateway/authentication-and-byok)
- [AssemblyAI 快速开始](https://www.assemblyai.com/docs/pre-recorded-audio/getting-started/transcribe-an-audio-file)
- [R2 S3 凭据](https://developers.cloudflare.com/r2/api/tokens/)

2026-11-10：本地 Gateway /v1/credits 与 AssemblyAI 列表接口均返回 200（仅丢弃响应体，不输出账户内容），R2 授权和真实签名写入已通过。生产已同步四个密钥；真实语音和纪要验收见 [验收记录](acceptance.md)。

## 会中助手（仅本地新增）

`ALLOW_LOCAL_LIVE_ASSISTANT=false` 为普通测试默认值，手动开启为 true 才会产生实时 ASR/问答/TTS 费用；生产另需显式 `LIVE_ASSISTANT_ENABLED=true`，当前未修改线上配置。可选非密钥配置：`ASSEMBLYAI_STREAMING_MODEL=universal-3-6-pro`、`AI_GATEWAY_SPEECH_MODEL=openai/tts-1`。问答复用现有文本模型。参见 [会中助手](live-assistant.md)。
