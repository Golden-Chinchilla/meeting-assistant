# 本地开发与部署

已发布的模型调整：文本默认与线上 Wrangler 配置已切换为 `openai/gpt-6.1-terra`，历史下方的 mini 配置记录保留；真实调用记录、收费复现脚本和限制见 [模型验收](processing.md)。无需新增迁移或凭据。

## 安装与运行

使用 Node.js 24 LTS 和 pnpm 12。Workers compatibility date 固定为 `2026-11-01`，与已安装本地运行时兼容。在仓库根目录执行：

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

默认访问地址以 Vite 输出为准。本地 API 在 Workers 运行时中执行，D1/R2 数据保存在 `.wrangler/` 等本地开发状态目录，不会自动写入云端。

```bash
pnpm typecheck  # TypeScript 检查
pnpm build      # 构建前端与 Worker
pnpm preview    # 通过 Wrangler 本地运行（构建配置由 Vite 插件生成）
```

健康检查：`GET /api/health`。身份与会议接口见 [API 说明](identity-history.md)。未知 API 返回 JSON 404。

## 凭据约定

当前访问码与历史功能不调用外部 AI，无需 AI 密钥。Wrangler 本地环境文件使用 `.dev.vars`，在本项目中相当于 `.env`；不要同时维护两份相互冲突的配置。示例 `.dev.vars.example` 包含 APP_ENV 和空的 AI_GATEWAY_API_KEY / ASSEMBLYAI_API_KEY 字段。本机 `.dev.vars` 已创建、权限设为 600，并被 Git 忽略；复制示例到已有配置前先确认不会覆盖自己的密钥。

在实际接入 AI 前，确认使用的账号与已有或新建凭据。后续需要 AssemblyAI API Key，以及已确定的 AI Gateway API Key；签名上传还需要限定到目标 R2 桶的服务端凭据。模型名、数据库绑定等不敏感配置与密钥分离。

真实密钥仅放本地已忽略的 `.dev.vars` 或生产 Workers Secrets，不使用 `VITE_` 前缀，不提交到 Git，不放进浏览器代码。

## 数据迁移

已提供 `migrations/0001_identity_and_meetings.sql`，创建 users、sessions、meetings 和 auth_rate_limits。首次启动前执行：

```bash
pnpm db:migrate:local
```

## 首次资源创建（当前账号已完成，不要重复创建）

1. 登录：`pnpm exec wrangler login`。
2. 创建数据库：`pnpm exec wrangler d1 create meeting-assistant`。
3. 将返回的真实 `database_id` 填入 `wrangler.jsonc`，替换零值占位 ID。
4. 创建私有桶：`pnpm exec wrangler r2 bucket create meeting-assistant-recordings`。
5. 完成业务迁移、R2 CORS、上传签名及任务实现后，为 Workflows 添加绑定。
6. 完成 AI 接入并配置生产 Secrets。
7. 核对账号、目标环境与数据库，执行 `pnpm db:migrate:remote`。
8. 执行 `pnpm deploy`，验证线上健康接口与前端页面。

以上创建、迁移和当前阶段部署已于 2026-11-10 完成，现已接入 Workflows、AssemblyAI 和 AI SDK/Gateway，见 [处理文档](processing.md)。后续代码发布执行 `pnpm deploy`；新增迁移时先核对目标，再执行 `pnpm db:migrate:remote`。若迁移到其他账号，须创建该账号自己的资源并更新 account_id / database_id，不要复用本账号的 ID。

当前 `preview_database_id` 为保留原本地模拟库的标识；不得用于远端预览开发。开发时默认仍在本地，不启用远端绑定。

## 开发约定

- 服务端位于 `src/server`，前端位于 `src/web`，共享类型与 Schema 位于 `src/shared`。
- 参数使用 Zod 校验，SQL 使用绑定参数，禁止拼接用户输入。
- 业务状态持久化；错误给出可操作的信息，日志避免敏感内容。
- 新增功能时同步更新文档与进度，不将 mock 数据或占位接口记作完成。
- 提交 pnpm 锁文件；不提交 node_modules、构建产物、本地数据和密钥。
- 保留 AI 工具自动添加的 Git co-author 署名。

## 骨架验证记录（2026-11-10）

- `pnpm typecheck`：通过。
- `pnpm build`：通过，生成 Worker 与前端资源。
- `pnpm dev`：本地启动通过；浏览器页面显示“API 已连接”。
- `GET /api/health`：200，返回约定的 JSON；未知 `/api/*`：404 JSON。
- `pnpm preview`：构建产物可启动，首页与健康接口可访问。
- 文档本地链接检查：通过。

以上仅记录骨架阶段当时的验证范围。当前音频、AI、编辑与线上部署均已实现，后续记录见下方及 README 链接的各阶段验收。

## 身份与历史验证（2026-11-10）

先启动本地服务，再在另一个终端运行：

```bash
pnpm test:integration
```

测试仅允许 HTTP localhost/127.0.0.1，默认端口 5173，可使用 `TEST_ORIGIN` 调整本地端口。测试创建独立用户，以两个 Cookie jar 模拟不同设备，通过真实 Hono + 本地 D1 验证。过期检查和清理调用本地 Wrangler，因此须在项目根目录运行，并使用相同本地 D1 存储配置。测试不会修改已有开发用户，但会增加短期限流计数。

本轮结果：11 项子检查及父检查共 12 项通过；类型检查与构建通过。浏览器已验证生成访问码、保存提示、新建与重命名、刷新恢复、退出及同码重新进入；删除接口由集成测试验证，浏览器验证确认与取消流程。390px 窄屏无横向溢出。

注意：新增 React Query 时，已有开发服务曾产生一次 HMR 依赖失配；重启开发服务并重新优化依赖后恢复正常，刷新后的浏览器日志无 error/warn。若在运行中的 dev 服务新增依赖遇到类似情况，停止服务后执行 `pnpm dev --force`。

## 首次配置云端资源记录（2026-11-10）

- GitHub 私有仓库：https://github.com/Golden-Chinchilla/meeting-assistant
- Cloudflare Worker：https://meeting-assistant.gaojieli2020.workers.dev
- D1 数据库：`meeting-assistant`，ID `8372a2fe-87c2-4922-ab9b-c108cfe8d3a3`。
- R2 私有桶：`meeting-assistant-recordings`，Standard；未启用公开访问。
- 应用部署环境变量：APP_ENV=production、AI_GATEWAY_MODEL=openai/gpt-5.4-mini。
- 首次身份版本部署时尚未配置生产 Secrets；后续已配置 AI 和上传签名凭据，当前字段与状态见 [环境变量清单](environment.md)。
- 首次部署当时未配置 GitHub→Cloudflare 自动构建集成、未邀请 collaborator；现已确认 AIDevSkyVision 接受邀请并具有 write 权限，最新提交状态见提交指南。

真实 HTTPS 冒烟检查已通过健康接口、Secure/HttpOnly Cookie、会议持久化、独立会话同码找回、草稿删除和退出。验证生成的临时用户和数据已清理。开发机本地数据库与线上数据库分离。

新增或更新生产 Key 时，通过 `pnpm exec wrangler secret put AI_GATEWAY_API_KEY` 和 `pnpm exec wrangler secret put ASSEMBLYAI_API_KEY` 交互式配置；本地填 `.dev.vars`。不要把真实 Key 放进命令参数、wrangler.jsonc、浏览器或 Git。

完整凭据和非密钥字段见 [环境变量清单](environment.md)。配置示例已补全签名上传与模型字段；原有验证记录描述的是当时状态。

## 音频阶段更新（2026-11-10）

- 本地与远端已应用 `0002_audio_uploads.sql`，音频能力已部署。
- R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY 已通过安全 stdin 写入 Workers Secrets；AI Key 仅保留本地，未触发推理。
- CORS 配置见 `config/r2-cors.json`，限定项目域名与两个本地开发 origin，暴露 ETag；R2 桶保持私有。
- 更新 CORS：`pnpm exec wrangler r2 bucket cors set meeting-assistant-recordings --file config/r2-cors.json`。
- 上传签名使用 aws4fetch（Web Crypto），不依赖 Node SDK 的 process.version 等运行时能力。
- `pnpm test:integration` 当前包含身份与音频共 23 项检查。执行前确保 dev 服务已稳定启动；修改配置/依赖时先停止 dev，再构建、重新启动，避免重优化期间执行测试。
- 浏览器录音本地测试可使用 `http://127.0.0.1:5173/?syntheticMic=1`。该入口仅在本地开发有效，生成合成音并使用真实 MediaRecorder/IndexedDB；构建产物不包含测试音源逻辑。普通入口使用真实麦克风，需用户授权。
- 90 分钟合成 PCM 只验证长文件传输，不替代作业的真实多人音频与 ASR/纪要验收。
- `.dev.vars` 会被 Cloudflare Vite 插件复制到忽略的服务端 dist 目录以供本地预览；禁止手动上传整个 dist 作为公开静态资源。部署仅公开 dist/client，真实凭据不在前端构建中。

## 编辑与语言切换阶段（2026-11-10）

新增 `0004_note_editing.sql` 和 `NOTE_TRANSLATION` Workflow，细节见 [编辑文档](editing.md)。自动测试保持 `ALLOW_LOCAL_TRANSLATION=false`；真实翻译需在 `.dev.vars` 显式打开并重启服务，完成后关闭。

发布顺序固定为：本地开发 → 类型检查/构建/适用测试及浏览器验证 → Git 提交并推送 → 远端增量迁移 → Cloudflare 部署 → 线上冒烟检查。GitHub push 当前不会自动部署。

## 维护清理（已提交推送并部署）

已清除未使用的导入、共享 Schema/类型、图标、旧遮罩样式和一条历史翻译文案；`pnpm typecheck` 增加未使用局部变量与参数检查。现有运行依赖均有用途，未删依赖；迁移、自动测试、可复现验收脚本、字体许可证及原作业文档保留。

一次性调试脚本、旧 SQL、预览页、日志和检索缓存共 17 个文件（约 10 MiB）已按用户要求直接删除，不再保留归档。验收音频、结果、访问恢复记录、Python 素材环境与 `.wrangler/` 本地数据库保留，不影响测试复现。

清理后类型检查、生产构建和 50 项本地测试全部通过；没有调用付费模型，修改文档的相对链接检查通过。

## 会中助手本地开发

先应用本地 0008 迁移，再根据 [会中助手文档](live-assistant.md) 开启 ALLOW_LOCAL_LIVE_ASSISTANT。普通 `pnpm test:integration` 要关闭此开关，避免自动测试产生费用。不要执行远端迁移、推送或部署，直到用户明确授权。

## 会中助手发布记录（2026-11-11）

用户后续明确授权推送部署；0008 已应用远端，生产 LIVE_ASSISTANT_ENABLED=true，模型与真实 D1 绑定已核对。发布前本地 67 项测试、类型检查和构建通过；线上真实短音频转写、问答、TTS、幂等及网页连接已验证。版本与边界见 [会中助手](live-assistant.md)。本地 ALLOW_LOCAL_LIVE_ASSISTANT 已恢复为 true 供手动体验，普通测试前关闭。

## 收尾审查与稳定回归

0009_live_client_ownership.sql 已按后续用户授权应用本地与线上，收尾修复已推送部署。身份与实时助手的并发/资源修复见 [审查记录](live-assistant-review.md)。热更新或重优化期间不要运行验收；可在关闭本地付费开关后构建，使用 `pnpm exec wrangler dev --port 8787` 运行稳定产物，再执行 `TEST_ORIGIN=http://127.0.0.1:8787 pnpm test:integration`。不要在回归过程中重新构建、修改配置或重启该服务。
