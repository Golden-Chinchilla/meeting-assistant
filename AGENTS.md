# 项目协作约定

## 阅读顺序与当前阶段

开始工作前阅读 `README.md`，然后按任务查阅 `docs/requirements.md`、`docs/architecture.md`、`docs/development.md` 和 `docs/roadmap.md`。
当前已实现并部署访问码、会话、会议历史、文件上传、录音暂存和私有回放，另已接入 Workflows、AssemblyAI 和 AI SDK/Gateway 生成双语纪要，另已实现逐条编辑同步、编辑历史和界面语言切换，见 `docs/editing.md`、`docs/identity-history.md`、`docs/audio.md` 与 `docs/processing.md`；不得把计划、占位或模拟结果描述成已完成的业务功能。

## 技术与目录边界

- 使用 TypeScript strict、React、Vite、Hono，线上运行于 Cloudflare Workers。
- `src/web/` 为浏览器代码，`src/server/` 为服务端，`src/shared/` 只放可公开的 Schema 和类型。
- D1 使用参数化 SQL，迁移放 `migrations/`；R2 保存私有原始录音，签名使用 aws4fetch。
- 耗时任务使用 Cloudflare Workflows，不依赖单次浏览器请求完成整场会议。
- 语言模型使用 Vercel AI SDK 统一接口，provider/model 选择集中在服务端；已接入 AI Gateway。API 用法按实际安装版本的文档核对。
- AssemblyAI 异步转写保留独立适配层，保证完整长音频、说话人、时间信息和任务恢复语义。
- 新增依赖按实际需求安装，提交 `pnpm-lock.yaml`；Node.js 24、pnpm 12。

## 业务不变量

- 同一访问码跨设备读取同一用户历史；所有会议、文件和编辑操作校验归属。
- 上传音频与网页录音均需支持；90 分钟是完整验收素材要求，不是固定输入长度。
- 保留原音频、带说话人的转写、中英文纪要及编辑记录；支持回放。
- 未提及的负责人、期限或决策不得编造；提议与确认决策区分；无依据的字段不显示占位内容。
- 人工编辑优先保留，另一语言按条目同步；以版本校验阻止旧响应覆盖新修改。
- 说话人编号不是实际身份识别；支持中文、英文及中英混说。

- 中文/混说补测与真实限制见 `docs/language-acceptance.md`；不得把已知人数约束说成逐句身份准确。

## 安全与资源

- 密钥仅在已忽略的本地配置或 Workers Secrets 中，不使用 `VITE_` 暴露，不写入日志和提交内容。
- 访问码、会话令牌服务端存摘要；R2 私有，签名 URL 限定对象和有效期。
- 不把整份长音频读入 Worker 内存，不假定录音数据块可独立解码；参见 `docs/audio.md`。
- 默认使用本地模拟绑定。远端资源配置和业务上线情况必须如实记录，不自动替换用户已有资源。
- 不在仓库提交大型测试音频；记录可下载来源、实际时长与许可署名。

## 验证与交付

- 默认仅在本地修改和验证，不自动发布。用户明确说“推送”或“推送到远端”时，表示授权完整发布流程：本地验证通过 → 提交并 Git push → Cloudflare 部署 → 线上复测，无需再单独询问部署；用户明确限定“只推代码、不部署”时遵循该限制。
- 代码变更执行适用的 `pnpm typecheck`、`pnpm build`；仅文档变更检查事实与链接即可。
- 有交互或 API 改动时验证相应用户链路；不要为文档修改编写测试。
- AI 集成需区分静态检查、模拟验证与真实付费调用，未实测不能声称效果达标。
- 功能变动同步更新 README、相关设计文档和 roadmap；列出限制与未完成项。
- 保留工具自动添加的 Git co-author 署名。
