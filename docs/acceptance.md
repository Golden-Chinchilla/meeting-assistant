# 早期补充验收：ICSI Btr002

> 这是另一份早期英语会议验收，本次作业提交采用用户指定的 [The KK Show 317（92 分 14.616 秒）](kk-show-317-acceptance.md)。本页时长、许可、费用和抽查数据只属于 ICSI，不能移作 KK Show 的结果。

日期：2026-11-10。生产环境：[meeting-assistant.gaojieli2020.workers.dev](https://meeting-assistant.gaojieli2020.workers.dev)。

## 原始素材与署名

- **ICSI Meeting Corpus，Btr002，2002-04-18**，ICSI（International Computer Science Institute）；爱丁堡大学 AMI/ICSI 站点托管分发。
- [完整混音 WAV 原文件](https://groups.inf.ed.ac.uk/ami/ICSIsignals/NXT/Btr002.interaction.wav)；[数据集说明及许可](https://groups.inf.ed.ac.uk/ami/icsi/)；[下载选择器](https://groups.inf.ed.ac.uk/ami/icsi/download/)。
- CC BY 4.0；此处沿用原文件、未裁剪或拼接。应用生成的转写/翻译/纪要是模型衍生结果，不是语料作者提供的人工标注。
- 音频：PCM WAV，16 kHz、单声道、16 bit；ffprobe 实测 **5318.904 秒（88 分 38.904 秒）**，**170,204,972 bytes（162.32 MiB）**。
- SHA-256：`c69a4ac62cb3cc9f0aae6a3fd29732759995ec8e00779ec5f3fd4e33c6935e7f`。
- 人工转写：[原始 XML ZIP](https://groups.inf.ed.ac.uk/ami/ICSICorpusAnnotations/ICSI_original_transcripts.zip)，其中 `Btr002.mrt` 列出 7 个 Participant，6 位佩戴近讲麦克风，一位开头短暂未佩戴麦克风发言。人工标注中的最后发声约 5210.5 秒，文件末尾含无发言区间。
- 会议讨论转写/标注规范及实例，包含多人交谈、重叠和数字朗读。它是英语会议，可以验证英语音频→中英双语纪要，不能代表中文及混说质量已通过。

## 复现

原文件保存在忽略的 `.local-test/`，不进 Git。先创建目录并从上述链接下载为 `.local-test/Btr002.interaction.wav`，之后：

```bash
RUN_PAID_ACCEPTANCE=1 node scripts/test-public-meeting.mjs
node scripts/inspect-public-meeting.mjs
```

第一条命令会创建测试用户/会议、按 8 MiB 分片上传整份原文件、确认保存并启动真实收费处理。已有 `.local-test/acceptance.json` 时恢复同一用户/会议和已收回执分片，避免新建重复测试。第二条只读结果并验证分页完整性、双语字段与依据 ID。

测试访问码保存在本机 `.local-test/acceptance.json`（600 权限，不提交），页面也已登录该验收空间。不能将运行脚本或类型检查当成真实模型结果；下方记录实际结果。

## 已完成的边界验证

- 整份原录音 21 个分片上传生产私有 R2 并合并；没有用公网原 URL 绕过应用上传。
- AssemblyAI 读取 R2 6 小时限时只读 URL，服务器保存真实任务 ID，Workflows 轮询。
- 三个并发处理请求均成功返回，使用同一个工作流和供应商任务。
- 首、中、末三处 1024 字节 Range 回放与本地原文件逐字节相同；未登录回放/转写/状态均返回 401。
- 两个独立会话输入同一访问码能读取同一状态；浏览器刷新后仍显示后台处理。
- `pnpm typecheck`、`pnpm build` 通过；本地 29 项全通过（24 项 HTTP 集成、5 项核查约束测试），包括上传、身份、结果接口隔离与禁止本地合成音频产生付费调用。

## 真实模型结果

首次完整处理已成功：2026-11-10 15:53:05 至 15:54:23（北京时间），78 秒。实际语音模型 `universal-3-5-pro`，语言 en，供应商报告时长 5319 秒；703 段发言、Speaker A–G 共 7 个聚类。首段 0.032 秒，末段至 5205.627 秒，与人工标注最后发声约 5210.5 秒接近。人数一致不代表每段身份都正确，未计算 DER。

初版纪要生成了一个缺少明确未来承诺的泛化行动项。抽查后收紧提示词：既有做法、个人偏好、可选建议归入议题；行动项须有明确未来承诺；不把讨论常规推成待办。仅重跑纪要，复用原转写任务和文本，保留初次结果用于对照。后续增加独立决策/行动核查，开启 GPT-5.4 mini medium 推理，并校验批准所引用的原话。两次核查曾因引用大小写/原话不匹配导致整次核查失败；已改为逐项丢弃不匹配的批准，保留独立有据的条目，测试覆盖该边界。

最终 16:11:15 至 16:11:41 完成核查（约 26 秒），任务为 completed、errorCode 为空；仍是原来的 AssemblyAI 任务，未重新收费转写。**最终 10 个议题、1 条规则类决策、2 项行动、5 个未解决问题**，全部中英文配对，引用均为合法发言 ID。两项行动分别有 B 的“会反馈”和“会提出建议”原话，负责人仅显示 B，无虚构姓名或期限。规则性说明是否应归为决策仍需人工确认；自动核查无法保证分类无误。

已通过实际浏览器切换中英文、加载 100→200 段、点击第 10 段定位至 50.379 秒、播放/暂停（readyState=4、无媒体错误、duration=5318.904），浏览器无捕获到的 warning/error。CLI 读取全部 703 段并核验分页总数与全部依据引用。

对照人工 XML 抽查约 1 分钟、43 分钟和 83 分钟的片段：主要讨论语义能对应，但多人重叠会被合并或遗漏，数字段出现串连/重复，专名也有误识别（如 Joel/Jill）。未做逐字校对或计算 WER/DER，不能把 7 个聚类与 7 位标注人数一致描述为逐段身份全部正确。

## 费用记录与估算

正常配置包含一次语音转写、一次纪要生成和一次独立核查。这份样本的最终生成/核查实际 Gateway 用量分别为：

| 调用 | 输入 token | 输出 token | Gateway 返回费用（USD） |
| --- | ---: | ---: | ---: |
| 纪要生成 | 27,497 | 2,660 | 0.03259275 |
| 最终 medium 核查 | 5,223 | 3,285（含 3,194 推理 token） | 0.01524375 |
| 合计 | | | **0.0478365** |

AssemblyAI 按返回的 5319 秒、官方公开单价 $0.21/h + 说话人 $0.02/h 估算约 **$0.339825**；这不是供应商账单的实扣记录，可能使用免费额度或受账户方案影响。与上述两次模型调用合计约 **$0.39/场**。

Cloudflare 未读取账单；若账号总量未超过 Workers/Workflows、D1、R2 免费额度，这一场没有新增现金费用。170.2 MB 原音频按 R2 Standard 标价连续保留一个月，线性存储折算约 $0.00255/月；实际按账号汇总、免费额度和计费单位进位，不能直接当作独立账单数额。Workflows 等待外部 API 时不计 CPU 时间。

开发期间为验证分类、核查、引用失败恢复又做了额外模型重跑和诊断，不能把上表当成整次开发累计支出；语音任务只有一次。当前版本会保存模型成功返回的费用与原始核查材料，但不是完整财务账本；Gateway 汇总费用查询返回 403，未取得账户累计实扣。

价格参考（2026-11-10 核对）：[AssemblyAI](https://www.assemblyai.com/pricing)、[Gateway 模型目录](https://ai-gateway.vercel.sh/v1/models)、[R2](https://developers.cloudflare.com/r2/pricing/)、[Workflows](https://developers.cloudflare.com/workflows/reference/pricing/)。

## 当前限制

人工编辑、双向同步和界面国际化已实现；中文及中英混说短样本补测见 [语言验收](language-acceptance.md)，本机桌面 Safari 验证见 [设备验收](device-acceptance.md)。尚未实现自动删除供应商数据或取消后台任务，未完成真实硬件麦克风与手机测试。Schema 和依据 ID 校验不等同于事实保证；重叠发言、弱声及数字识别仍可能错误，需要回听。

## 编辑阶段补充

原始 AI 结果继续保存在私有 R2。2026-11-10 为编辑同步验收，对公开测试会议的一条行动项做了人工改写并同步英文，当前界面标记人工编辑 v4；初始结果和各版本均可从“历史”查看。此次编辑未重新转写录音，验收细节见 [编辑说明](editing.md)。
