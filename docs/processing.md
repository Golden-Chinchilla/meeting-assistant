# 转写、说话人和双语纪要

## 用户流程

保存录音后，点击“转写并生成纪要”。后台 Workflow 继续处理，浏览器每 5 秒刷新状态；关闭页面不会取消任务。转写完成即可逐段查看 Speaker 标记和起止时间，点击时间定位底部播放器中的录音。纪要与转写通过标签切换，纪要可以切换中文/English，空类别、未明确的负责人和期限不显示。

已实现生成、查看、人工编辑、双向同步和整站语言切换，见 [编辑文档](editing.md)。说话人字母只代表声音聚类，不是姓名识别。

本地待发布的展示调整：没有结果时仅显示启动/处理状态，不显示内容标签；转写先完成时直接展示转写，纪要生成中或失败不影响读取；两份结果齐全后提供纪要/转写切换。切到转写会收起纪要依据面板。后台处理与计费流程不变，验证范围见 [界面说明](interface.md)。

## 实现和数据

- `ai@7` 的 `generateText` + `Output.object`，通过 `createGateway({apiKey})` 显式鉴权，默认 `openai/gpt-5.4-mini`。
- AssemblyAI 原生 fetch 独立适配层，模型优先级 `universal-3-5-pro`、`universal-2`，自动检测语言、`speaker_labels: true`。实际模型和语言来自供应商结果。用户确定人数时可在开始处理前选择 1–30 人，持久化为 expected_speakers 并传给供应商；默认自动，提交后不可更改。
- Workflows 持久化提交、轮询、纪要、决策/行动核查及完成步骤。轮询间隔 30 秒，最多 3 小时；GET 可退避重试，付费提交、纪要生成和核查调用不自动重试。
- D1 `meeting_processing` 保存 workflow ID、供应商任务 ID、阶段错误、R2 指针、时间和生成/核查 token 用量与 Gateway 返回费用。转写与双语纪要 JSON 放私有 R2 `results/{meetingId}/`；避免将长转写作为 Workflow 步骤返回值或塞入 D1 单元格。
- 供应商获取 6 小时只读签名 URL，桶保持私有。浏览器仅通过会话接口读取结果。外部 AI 会收到录音/转写；本项目没有启用供应商零留存保证。
- 生成纪要读取全文转写（当前限 100 万字符），输出 Schema 校验、依据 ID 校验。再用同一个 Gateway 模型独立核查候选决策/行动项（medium 推理），审核同时检查中英文候选及引用前后各两段上下文，确认后续是否修订或延期；只保留核查批准的条目，并逐项丢弃没有合法依据/原话的批准，仅保留引用原话是其所引发言实际子串的条目（仅归一化空白、引号及破折号字形）；核查完成前不展示纪要。提示词区分提议和确认决策，但这些措施不能保证事实完全正确，仍须回听核对。

## 恢复与计费边界

重复点击使用当前 workflow ID，不重复创建付费任务。失败后“继续处理”创建新 Workflow，复用已有供应商任务、转写和纪要；生成失败可重新生成；核查失败复用已保存草稿、仅重试核查。重试可能再次产生对应语言模型费用。录音正在处理或已有结果时不能移除，避免任务读取被删对象。

POST 返回丢失可能意味着供应商已创建任务。服务端在调用前保存 `submission_started`，没有取得任务 ID 时标记 `SUBMISSION_UNCERTAIN` 并阻止盲目重试。管理员需在 AssemblyAI 控制台按时间核对任务，再通过参数化 D1 运维操作补回该会议的 `provider_job_id`、清除 `error_code`，之后继续处理；暂未做管理员 UI。不能宣称外部服务恰好一次计费。

后台创建失败时保留已预留 workflow ID，再次点击可恢复。Workflow 平台级故障（如进程被手工终止）可能未写入应用失败状态，需运维检查；供应商报告实际失败调用也可能扣费；记录成功返回的生成/核查用量及 Gateway 费用，核查引用校验失败也先保存用量与审计材料。当前未实现取消任务、自动清理供应商数据或多会议全局并发限额。

本地默认禁止付费处理；`ALLOW_LOCAL_PROCESSING=true` 且为开发环境时，可对 64 MiB 以下样本运行真实 Workflow，由本地 R2 流式发送至语音服务的上传接口。完成测试后应关闭开关；生产仍使用 R2 限时签名。见 [语言验收](language-acceptance.md)。

## API

以下接口均验证会话及会议归属，写接口验证 Origin。

| 接口 | 用途 |
| --- | --- |
| POST `/api/meetings/:id/process` | 启动/继续后台任务，JSON 可含 speakersExpected（null 或 1–30）；返回 202，已完成返回 200 |
| GET `/api/meetings/:id/processing` | 阶段、错误、时间、转写可用性及双语纪要 |
| GET `/api/meetings/:id/transcript?offset=0` | 每页最多 100 发言段，返回 total/next、实际语言与模型 |

## 验证

类型检查、构建、本地 50 项验证（含身份、音频、编辑、核查、排版和已完成任务的幂等性）；包含结果接口隔离、本地禁止付费调用、非法分页参数及原有音频/身份回归。正常完整处理包含两次语言模型调用：生成与核查。核查仍是模型判断，不能代替人工核对。

真实长音频结果见 `docs/acceptance.md`，不将合成音频运输测试等同于语音识别验证。

官方资料：[SDK 结构化输出](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data)、[Workflows 重试](https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/)、[AssemblyAI 说话人](https://www.assemblyai.com/docs/pre-recorded-audio/label-speakers)。

供应商返回终态 error 时继续处理仅重查原任务，不会自动新建另一个付费语音任务；需管理员核对后恢复/重置，或新建会议重新提交。

2026-11-10：已增加“查看依据”原话面板与底部播放器联动，见 [界面说明](interface.md)。

2026-11-10：中文/混说样本的完整本地链路与已知人数对照见 [语言验收](language-acceptance.md)。转写只做空白排版归一化，变化时保存 rawText；普通英文词片段不猜补，原音频保留。
