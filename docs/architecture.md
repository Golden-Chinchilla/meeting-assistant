# 技术架构与设计决策

本文描述当前实现：React 工作台、Hono API、D1 业务数据和私有 R2 文件存储，以及 Workflows 编排的转写、双语纪要和逐条编辑翻译。身份实现见 [访问码与历史](identity-history.md)，真实模型结果与限制见 [验收记录](acceptance.md) 和 [语言验收](language-acceptance.md)。

## 选型

| 层次 | 技术 | 原因 |
| --- | --- | --- |
| 语言 | TypeScript + SQL | 前后端类型一致；业务数据适合关系查询 |
| 前端 | React + Vite | 录音、上传和编辑为主的 SPA，构建路径简单 |
| API | Hono + Workers | 轻量路由，直接访问 Cloudflare 绑定 |
| 静态资源 | Workers Static Assets | API 与页面同域部署 |
| 数据 | D1 | 用户、会议、任务指针、可编辑纪要与版本历史 |
| 文件 | R2 Standard | 原始音频和大体积模型响应；私有桶 |
| 任务 | Workflows | 持久化步骤、等待和失败重试 |
| ASR | AssemblyAI universal-3-5-pro | 官方支持普通话、英语、中英切换；异步录音处理 |
| 说话人 | AssemblyAI speaker_labels | 同一转写任务获取说话人和发言区间 |
| 纪要/翻译 | OpenAI gpt-6.1-terra，经 AI SDK/Gateway | 长上下文与结构化输出；统一双语生成和条目翻译 |

模型名通过服务端配置管理，已完成真实调用；语音分组和部分混说识别仍有限制，不能以供应商能力声明代替验收。

## 依赖策略

已安装：React、React DOM、Hono、Zod、TanStack Query、idb、aws4fetch、@noble/hashes、ai；开发工具包括 TypeScript、Vite、Cloudflare Vite 插件、Wrangler 和类型声明。

界面使用项目 CSS、SVG 图标和轻量中英文字典；字体通过 Fontsource 自托管。AssemblyAI 使用原生 fetch，D1 使用参数化 SQL。新增依赖以实际需要为准。

## 处理流程

1. 用户输入访问码，服务端验证后签发会话。
2. 服务端创建会议和 R2 分片上传任务，浏览器上传文件或已录制数据。
3. 服务端确认对象上传完成；用户点击处理后启动关联会议的 Workflow。
4. 生成私有录音的限时可读 URL，提交 AssemblyAI；保存提供商任务 ID。
5. Workflow 睡眠并轮询任务，完成后保存转写与说话人片段。
6. 将带片段 ID 的转写传给语言模型，生成中英文对齐的结构化纪要。
7. 独立核查决策/行动项及引用原话，校验结果并写入私有 R2，D1 保存指针和状态；浏览器按需轮询状态。

大文件不得完整读入 Worker 内存。录音需增量暂存或上传，避免 90 分钟录音全部堆积内存；MediaRecorder 产生的数据块不能直接假定每块都是独立可解码音频。上传分片按顺序还原同一原始文件。签名 URL 的有效期须覆盖提供商读取时间；过期后可重新签发。

## 纪要与同步

每条纪要具有稳定 ID、类别、中英文内容、证据片段 ID、版本号及来源。行动项的负责人、期限可为空；呈现时省略不存在的字段。模型输出使用严格 Schema，服务端做依据编号检查；事实语义仍需人工核对；Schema 本身不保证事实正确。

人工编辑先保存原文与版本，再异步更新另一语种。更新仅在源版本未变化时写入，否则丢弃过期结果。同步失败保留人工修改、标记状态并允许重试，不能重新总结整场会议覆盖人工内容。人工新增内容标记来源，不能伪装成录音证据。

## 数据模型

| 表 | 关键字段 |
| --- | --- |
| users | id、access_code_hash、created_at |
| sessions | token_hash、user_id、expires_at |
| meetings | id、user_id、title、audio_key、status、timestamps |
| meeting_processing | meeting_id、workflow_id、provider_job_id、submission_started、transcript_key、notes_key、error_code、usage_json、timestamps |
| note_documents | meeting_id、source_key、created_at |
| note_items | meeting_id、id、category、content_json、evidence_json、origin、version、sync_status、active_job_id |
| note_sync_jobs | id、meeting_id、item_id、version、source_language、source_json、status、result_json、usage_json |
| note_revisions | id、meeting_id、item_id、event、language、content_json、version、created_at |
| meeting_speakers | meeting_id、speaker、name、version、updated_at |
| segment_speaker_names | meeting_id、segment_id、name、version、updated_at；单段显示名覆盖 |

上述表已通过 0001–0007 迁移部署，另有 auth_rate_limits、audio_uploads、audio_upload_parts。转写片段及原始纪要 JSON 存 R2；可编辑纪要与历史存 D1，不另建 transcript_segments 表。

状态：draft → uploading → queued → transcribing → generating → completed；失败保存失败阶段，重试复用已有音频和转写。数据库约束、索引、同步任务字段在各功能实现时确定。

## 身份与安全

访问码是访问凭据，应高随机度生成；服务端保存摘要。会话使用随机令牌、HttpOnly/Secure/SameSite Cookie，并校验过期。所有查询、上传、下载和修改检查用户归属；写接口校验来源，限制访问码尝试频率。生产密钥使用 Workers Secrets。

R2 保持私有。浏览器与转写服务仅获取限定对象与期限的签名 URL。日志不输出密钥、访问码或完整会议内容。外部 AI 会接收到录音/转写，需在产品中说明数据流向；供应商保留策略在接入时核实。

## 官方参考

- [React + Hono on Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/more-web-frameworks/hono/)
- [Workflows](https://developers.cloudflare.com/workflows/)
- [R2 签名 URL](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
- [AssemblyAI 模型](https://www.assemblyai.com/docs/pre-recorded-audio/select-the-speech-model)
- [GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

## 模型接入层调整（2026-11-10）

使用 Vercel AI SDK 统一文本生成与结构化输出，业务层保留 `generateNotes` / `translateNote` 服务边界。SDK 运行于 Cloudflare Workers，不要求部署到 Vercel。

SDK 与 Gateway 不同：SDK 是代码库；Vercel AI Gateway 是外部模型请求路由服务，可统一鉴权、路由与模型配置。接入通道已确定使用 AI Gateway，应用代码使用 AI SDK 统一调用。Gateway 不是免费模型，仍需账号、凭据和调用预算；Cloudflare 部署下使用显式服务端 Gateway API key，不依赖 Vercel 部署 OIDC 或自动读取 process.env。

2026-11-10 已在 Gateway 公开模型目录核实 `openai/gpt-5.4-mini` 存在；现已配置凭据并接入，真实调用验收见 [验收记录](acceptance.md)。切换模型仍需验证上下文、Schema 支持、双语质量、费用与供应商数据策略。

AssemblyAI 的异步长音频/说话人链路保留独立适配层，不因文本模型 SDK 统一而丢失供应商专用能力。所有调用仍从 Cloudflare 后端发出。将外部 Gateway 作为 AI 服务接入通道是本项目对作业允许外部 AI API 的解释，应用部署、后台编排和业务存储继续使用 Cloudflare。

参考：[AI SDK](https://ai-sdk.dev/docs/introduction)、[Gateway](https://ai-sdk.dev/providers/ai-sdk-providers/ai-gateway)、[Gateway 鉴权](https://vercel.com/docs/ai-gateway/authentication-and-byok)。

## 已实现音频链路

具体接口与边界见 [音频文档](audio.md)。R2 原生绑定创建/合并分片，aws4fetch 在 Workers 中生成 SigV4 查询签名，避免 Node SDK 运行时依赖。浏览器通过 XHR 获取上传进度与 ETag 回执，D1 保存任务和已确认分片。文件指纹使用增量 SHA-256，全程只读取单个 8 MiB 块；录音用 IndexedDB 增量保存。

签名、multipart uploadId、对象 key 均只在服务端关联用户/会议；浏览器仅拿到该分片的短期 URL。内容、大小校验完成后才关联录音，上传完成不等同于转写开始。

## 逐条编辑与翻译

编辑投影与追加历史位于 D1，原始生成结果继续保存在 R2。源文保存与版本、翻译任务在一个原子批次提交；翻译独立运行于 `note-translation` Workflow。目标语言发布必须满足当前版本与任务 ID 相符，发布后版本再次递增。细节见 [编辑说明](editing.md)。界面语言仅是浏览器偏好，不参与模型翻译。

## 会中助手（已部署，待真机验收）

新增同源鉴权 WebSocket 代理 AssemblyAI 流式 ASR，以 AudioWorklet 采集同一麦克风的 PCM 旁路。最终讨论和 AI 建议分别持久化 D1，经现有 AI SDK/Gateway 做问答和 TTS。0008 创建 live_sessions/live_turns/live_answers，已应用本地与线上。AI 播报期间禁用输入音轨，原录音保存静音间隙，避免把外放回复当参会者发言。接口、上下文边界和验证见 [会中助手](live-assistant.md)。

本地待发布的收尾修复：0009 为 live_sessions 增加 client_id，隔离浏览器操作归属与每次 Socket 的 connection_id，避免旧清理终止新操作。Socket 心跳检查原登录仍有效；生成限额在租约内核对，TTS 缓存发布和释放匹配租约；迟到对象会清理。仅本地迁移，线上仍为 0008；见 [审查记录](live-assistant-review.md)。
