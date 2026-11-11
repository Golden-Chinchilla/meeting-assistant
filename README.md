# Meeting Assistant

部署于 Cloudflare 的中英双语会议助手。支持上传或录制会议音频，形成带说话人标记的转写，并生成双语会议纪要；支持逐条编辑、另一语言自动同步和版本历史。

> 当前阶段：访问码、会议历史、音频上传、浏览器录音和私有回放已实现并部署。支持可恢复分片上传及浏览器录音暂存。后台转写、说话人区分和双语纪要已接入；人工编辑、双向同步、版本冲突保护、编辑历史和界面中英文切换已实现；细节见编辑文档。

## 文档导航

- [会中实时助手（已部署，待真机验收）](docs/live-assistant.md)：同一房间单设备收音、唤醒词/按钮、文字与语音回复。
- [中文及混说验收](docs/language-acceptance.md)：公开样本、已修问题与识别限制。
- [浏览器与真机验收](docs/device-acceptance.md)：Safari 实测结果、手机和麦克风操作步骤。
- [编辑与语言切换](docs/editing.md)：原文先保存、后台翻译、版本冲突及历史。
- [界面与交互](docs/interface.md)：三栏工作台、原话核对、播放器及响应式验证。
- [AI 协作约定](AGENTS.md)：项目边界、工程规范和验证要求。
- [转写与双语纪要](docs/processing.md)：模型、后台任务、恢复和接口。
- [本次提交录音](docs/kk-show-317-acceptance.md)：The KK Show 317，92 分 14.616 秒，官方音频与实际文件核对。
- [早期 ICSI 补充验收](docs/acceptance.md)：另一份英语录音的独立处理结果与许可。
- [音频来源与格式](docs/audio.md)：公开素材、输入范围与测试记录。
- [业务背景与需求](docs/requirements.md)：用户场景、硬性要求、验收标准和非目标。
- [技术架构](docs/architecture.md)：技术选型、数据设计、异步流程和安全边界。
- [环境变量与密钥清单](docs/environment.md)：待填写凭据、默认值与线上配置方式。
- [本地开发与部署](docs/development.md)：启动方式、Cloudflare 配置和凭据约定。
- [访问码与会议 API](docs/identity-history.md)：身份流程、接口、边界与验证。
- [实施计划](docs/roadmap.md)：开发顺序、阶段产物和当前进度。
- [提交与验收清单](docs/submission.md)：90 分钟测试及作业交付要求。

## 本地启动

需要 Node.js 24 和 pnpm 12。

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

打开命令输出的本地地址。访问 `/api/health` 应得到：

```json
{"status":"ok","service":"meeting-assistant","stage":"audio-input"}
```

本地身份与历史功能无需 API Key、Cloudflare 登录或远程资源，需先应用本地迁移。Vite 通过 Cloudflare 插件在本地 Workers 环境运行 API，D1/R2 绑定使用本地模拟资源。

```bash
pnpm typecheck
pnpm build
pnpm preview
```

## 技术选型

- 语言：TypeScript、SQL；包管理：pnpm。
- 前端：React、Vite；后端：Hono、Cloudflare Workers。
- 存储：D1 保存业务数据，R2 保存原始录音。
- 后台任务：Cloudflare Workflows。
- 会后语音：AssemblyAI Universal-3.5 Pro + Speaker Diarization；会中实时语音：Universal-3.6 Pro。
- 助手语音回复：OpenAI TTS-1，经 Vercel AI SDK/Gateway。
- 纪要与翻译：OpenAI GPT-6.1 Terra，经 Vercel AI SDK 统一接口，经 AI Gateway。

前端使用 TanStack Query 管理服务端数据，字体使用 Fontsource 自托管的 IBM Plex Sans 与 Noto Sans SC。模型经 AI SDK/Gateway 接入。安装版本以 `pnpm-lock.yaml` 为准。

选型理由：AssemblyAI 在同一个异步任务中提供长录音转写、说话人分组与时间信息，便于保存任务 ID 和失败恢复。GPT-6.1 Terra 用于双语结构化纪要、决策/行动核查和逐条翻译；AI SDK 统一调用接口，Gateway 集中管理服务端模型配置。会中采用同厂商流式接口，复用已有鉴权并保留中英混说能力；TTS-1 用于短回复播报，复用 Gateway 鉴权，不另增厂商密钥。真实中文和混说效果与限制见 [语言验收](docs/language-acceptance.md)，切换模型仍需重新验证。

## 完成范围与取舍

- 已通过真实文本验收并部署 `openai/gpt-6.1-terra`。测试范围、费用与复现入口见 [模型切换验收](docs/processing.md)。历史音频转写和纪要不会自动重跑。
- 已部署：访问码空间与跨设备历史、文件上传/分片恢复、网页录音暂存、私有回放、说话人转写、中英双语纪要及独立核查、双向编辑同步与历史、双语界面、说话人改名、段落定位播放、转写自动跟随和平滑回顶。
- 本次提交使用用户指定的 The KK Show 317 完整多人中英混说音频，实测 **92 分 14.616 秒**，线上已完成上传与处理；证据范围见 [素材记录](docs/kk-show-317-acceptance.md)。
- 早期补充验收已完整处理公开 ICSI 多人英语会议 **88 分 38.904 秒**，另有普通话和中英混说短样本。来源、许可、实际结果和费用记录见 [完整验收](docs/acceptance.md)。
- 转写自动跟随、当前段高亮及后续分页加载已发布；本地类型检查、构建和完整 68 项回归已通过，线上实际播放/自动切段与暂停同步已验证。
- 已发布版本尚不包含：后台任务取消、自动清理供应商数据；真实手机/电脑组合和物理麦克风权限仍未记录完整验收。参见 [真机步骤](docs/device-acceptance.md)。
- 关键取舍：先保存录音再异步处理，上传和实时转写分开；浏览器关闭后后台处理继续，上传本身不后台运行。使用访问码代替账号体系，持码者可访问整个用户空间，访问码丢失不提供找回。
- 说话人编号表示声音聚类，改名仅是会议内显示映射；重叠、弱声及部分混说可能错识别。纪要依据与核查有助于回听验证，不能保证事实或分类完全正确。文字播放高亮按段落时长估算，不是逐词对齐。
- 外部 AI 接收录音或转写，未启用供应商零留存保证；录音私有存储于 R2。编辑仅修改已有纪要条目，当前不支持新增/删除条目。

## 评审入口

先使用提交邮件中单独提供的访问码进入已保存的验收空间；选择该访问码下实际保存的会议，依次查看纪要、转写、回放及编辑同步；本次 KK Show 素材及早期 ICSI 补充验收分别记录于提交指南。操作顺序、原始音频链接和提交材料见 [提交指南](docs/submission.md)。真实访问码、API Key 和会话 Cookie 不写入仓库。

## 部署状态

已于 2026-11-10 完成首次部署：

- 应用：[meeting-assistant.gaojieli2020.workers.dev](https://meeting-assistant.gaojieli2020.workers.dev)
- 私有仓库：[Golden-Chinchilla/meeting-assistant](https://github.com/Golden-Chinchilla/meeting-assistant)（从原作业模板创建）
- Workers：`meeting-assistant`；D1：`meeting-assistant`；R2 私有桶：`meeting-assistant-recordings`。
- D1 已应用 0001–0009 迁移，包含可选说话人数提示；R2 支持私有录音及签名分片上传。R2 签名凭据已配置为生产 Secrets；AI Secrets 已配置。
- 本地 `.dev.vars` 不提交；生产凭据使用 Workers Secrets。GitHub push 暂不触发自动部署，当前通过 `pnpm deploy` 发布。

本地 D1 仍使用单独的模拟库；线上数据库 ID 已写入 `wrangler.jsonc`。配置与部署方法见 [开发说明](docs/development.md)。

## 作业来源

[原始作业](https://github.com/AIDevSkyVision/meeting-assistant-take-home) · [评分标准](https://github.com/AIDevSkyVision/meeting-assistant-take-home/blob/main/EVALUATION.md)

需求整理于 2026-11-10。完整提交应以原始作业当时的要求为准。

## 当前可体验的流程

1. 首次点击“生成我的访问码”，复制并保存访问码，确认后进入空间。
2. 新建会议草稿，查看详情、修改名称或删除空草稿。
3. 刷新页面仍保持会话；退出后输入原访问码，恢复相同历史。
4. 另一浏览器/设备访问同一个服务，输入相同访问码即可访问同一用户数据。手机需访问可达的部署地址；本地 127.0.0.1 只在开发机可用。
5. 上传或录制音频，保存后点击“转写并生成纪要”；转写可用后即可读取，纪要完成后通过标签切换两份结果并核对原话依据。
6. 编辑任一语言的纪要，保存后自动同步另一语言，并可查看修改历史。

已发布：点击说话人标签可设置本场会议统一显示的姓名，清空可恢复编号；名称跨会话保存，原转写内容与编号保留。点击任一转写段落即可定位播放；纪要/转写长列表向下滚动后提供平滑回到顶部按钮。迁移 `0006_speaker_names.sql` 已应用本地与线上。

已发布：说话人改名可选择“仅这段发言”或“所有同编号标签”，默认单段；批量更新保留单段覆盖，清空单段名重新继承整组名称。迁移 `0007_segment_speaker_names.sql` 已应用本地与线上。线上转写间距曾收紧至约 9px；已按反馈恢复此前间距，并部署放大的播放图标、左侧留白及时间与正文首行对齐调整。

已发布：转写列表随实际音频进度切换当前段落、播放/暂停图标和估算文字高亮，自动滚动并加载后续分页；手动滚动浏览会暂停跟随，可用“跟随播放”恢复。无新增数据库迁移。

侧栏使用紧凑单行与状态图标；桌面支持有边界的拖动调宽、记忆、键盘调节和双击重置。细节和发布记录见 [界面说明](docs/interface.md)。

已发布：统一收紧纪要、转写、编辑弹窗与原话面板；正文输入随内容自适应高度，文件信息展开不推动正文。原话面板支持有边界的桌面调宽、片段暂停/续播及基于段落时间的估算文字高亮。

访问码只在生成时返回一次，服务端仅存摘要，不提供找回接口。页面无需输入邮箱或注册密码。界面可独立切换中文/英文，不改变纪要内容语言。

本地集成验证（先启动 `pnpm dev`）：`pnpm test:integration`。检查跨会话恢复、用户隔离、分页、会话撤销/过期、输入校验、来源校验和限流；仅向本地服务发请求，测试创建的数据会按测试用户清理。

## 音频功能

在会议详情中选择文件上传，或点击“开始麦克风录音”。录音停止后，从“本地暂存录音”选择并上传；上传完成后可在网页回放、拖动进度或移除录音。

- 支持 MP3、PCM WAV、AAC M4A/MP4 音频及 WebM，单文件上限 1 GiB。
- 生产使用 8 MiB R2 签名分片直传；本地使用鉴权流式接口写入模拟 R2。
- 失败/暂停后可继续；刷新后需重选同一文件，录音则从当前浏览器的暂存列表恢复。
- 已上传录音可跨设备访问；未上传的暂存仅在原浏览器中。
- 当前状态“已保存 · 待转写”表示录音已保存，点击“转写并生成纪要”后开始后台处理。

实现、接口和验证边界详见 [音频文档](docs/audio.md)。

## 会中助手（已部署，待真机验收）

支持单房间单设备录音期间的实时讨论上下文、语音唤醒/按钮提问、文字与语音建议；复用 AssemblyAI 与 AI Gateway 凭据。0008 已应用本地和线上，线上已开启此功能并通过中英文短音频、问答、TTS 和浏览器连接检查。配置、半双工收音间隙与真实设备待验收项见 [会中助手](docs/live-assistant.md)。Gmail 中文草稿已同步实时助手、最新边界和用户指定访问码，仍未发送。

已发布的界面修正：会中助手提问行对齐、重复分隔线和工作状态动画；用户已反馈线上收音、回复及语音唤醒正常，具体设备范围仍未完整记录。参见 [界面说明](docs/interface.md)。

收尾审查修复已发布：强化助手启动主按钮，并修复旧连接清理、新会话上下文、自动播报设置与录音静音的竞态，增加服务端缓存/租约及登录撤销检查。新增 0009 已应用本地和线上。范围与验证见 [审查记录](docs/live-assistant-review.md)。
