# 提交与验收清单

## 仓库与时间

- 使用原仓库的 Use this template 创建自己的 Private 仓库。
- 邀请 `AIDevSkyVision` 为 collaborator。
- 收到作业后 2 天内提交；原文建议投入 1–2 小时，允许部分完成，但必须说明缺失和取舍。
- 保留工具自动添加的 Git co-author attribution。
- 已从模板创建私有仓库 `Golden-Chinchilla/meeting-assistant` 并关联本地。当前线上支持身份、会议历史、上传/录音与回放；已接入转写、说话人和双语纪要，已完成编辑同步与整站国际化，已于 2026-11-11 发出 AIDevSkyVision 协作者邀请，等待接受；Gmail 提交草稿已建立，等待用户审阅，尚未发送。
- 2026-11-10 提交前只读核对：GitHub 仓库仍为 Private；`AIDevSkyVision` 既未出现在 collaborator 列表，也没有待接受的邀请。尚未发送邀请或提交邮件。

## 完整音频测试

- [x] 自己找到约 90 分钟的多人录音，确认来源、许可和实际时长
- [x] 使用整段音频跑通上传、转写、双语纪要、保存与回放
- [x] 对照人工转写抽查说话人、重点、决策、负责人和期限；存在的识别/分类风险见验收记录
- [x] 编辑任一语言后验证另一版本同步（见编辑验收记录）
- [x] 独立会话输入相同访问码，验证历史与回放（实际手机/电脑真机组合仍待补测）
- [x] 记录实际时长、文件大小、处理耗时、模型、错误与已知限制
- [x] 提供原始音频附件或评审可下载链接

可从 [ICSI](https://groups.inf.ed.ac.uk/ami/icsi/download/) 或 [AMI](https://groups.inf.ed.ac.uk/ami/corpus/) 筛选素材，本次已选定 Btr002 完整混音（88 分 38.904 秒），结果见 [验收记录](acceptance.md)。按来源许可署名。另备短的中文和中英混说样本检查语言覆盖。音频用于功能测试，不用于模型训练。

## 介绍视频

用户于 2026-11-11 提供：[Loom 介绍视频](https://www.loom.com/share/39c48e2e3b564c0683897f3c291bf6cd)。链接已加入下方邮件草稿。用户已明确确认视频露脸且未超过两分钟。网页工具未读取视频内容，不额外推断画面内容或访问限制。

## 邮件材料（准备状态，不代表已发送）

发送至 `aidevelopment@skyvisioninsurance.com`：

- [x] 私有仓库链接及 README 直达链接
- [x] Cloudflare 应用 URL
- [x] 可用评审访问码已在本机忽略的验收记录中保留，2026-11-11 独立会话验证可读 4 场会议，含已完成 ICSI 长会议；真实码仅填入私下邮件
- [x] 约 90 分钟原始多人音频文件或下载链接
- [x] 已收到 Loom 介绍视频链接
- [x] 用户已确认视频露脸、时长不超过 2 分钟
- [x] 邮件署名：高捷利
- [x] 已发出 AIDevSkyVision 协作者邀请（待接受）；个人私有仓库不支持此次只读邀请，采用普通 write 协作者权限，未授予管理权限
- [x] 已在 Gmail 建立提交草稿，包含真实评审访问码；已核对收件人、署名、视频链接及草稿状态
- [ ] 用户审阅后发送提交邮件；当前未发送

## 评审快速体验

1. 打开 [线上应用](https://meeting-assistant.gaojieli2020.workers.dev/)，输入邮件中单独提供的评审访问码；该码应对应含验收会议的用户空间。
2. 打开 `ICSI Btr002 · 88分钟多人会议验收`，查看中英文纪要、转写与保存的原始录音。切换纪要语言与界面语言，确认两者独立。
3. 在纪要条目点击“查看依据”，核对原话和上下文，定位播放；在转写页点击段落播放。可修改说话人显示名，刷新后复查；清空可恢复编号。
4. 编辑一条纪要并保存，等待另一语言同步，查看编辑历史。此操作会调用付费语言模型，且会保留人工修改。
5. 查看中文与中英混说验收会议，对照 [已知识别限制](language-acceptance.md)；另在其他浏览器输入同一码验证历史和回放。

完整原始测试音频：[ICSI Btr002 WAV](https://groups.inf.ed.ac.uk/ami/ICSIsignals/NXT/Btr002.interaction.wav)，88 分 38.904 秒，未裁剪/拼接，CC BY 4.0，ICSI / 爱丁堡大学 AMI/ICSI 分发。详见 [素材与验收](acceptance.md)。

## 邮件草稿（尚未发送）

主题：Meeting Assistant Take-Home Submission — 高捷利

Hello SkyVision team,

Please find my meeting assistant submission below:

- Private repository: https://github.com/Golden-Chinchilla/meeting-assistant
- README: https://github.com/Golden-Chinchilla/meeting-assistant/blob/main/README.md
- Application: https://meeting-assistant.gaojieli2020.workers.dev/
- Reviewer access code: <REVIEW_ACCESS_CODE — insert only in the private email>
- Original full test recording: https://groups.inf.ed.ac.uk/ami/ICSIsignals/NXT/Btr002.interaction.wav
- Introduction video: https://www.loom.com/share/39c48e2e3b564c0683897f3c291bf6cd

The app supports audio upload and browser recording, speaker-labeled transcripts, Chinese and English notes, bidirectional note editing, and persistent meeting history and playback across devices. The original test recording is an 88-minute 39-second multi-speaker ICSI meeting. Additional Mandarin and code-switching samples, implementation choices, and known limitations are documented in the repository.

A single-room, single-device real-time assistant is also available, with wake-phrase/button activation and text/spoken replies in the question’s language. Microphone input is muted during spoken replies. Real meeting-room and mobile-device acceptance remains pending. Speaker diarization and mixed-language transcription can contain errors, as detailed in the acceptance notes.

Best regards,
高捷利

署名和视频链接已填写；真实访问码仅填在 Gmail 私下草稿中，本模板不包含真实码。视频露脸和时长由用户确认。邀请已发出、待对方接受；邮件草稿已核对但未发送，等待用户审阅。

## 最终发布与敏感信息检查

2026-11-11：已有验收访问码通过独立会话验证，含 4 场会议和已完成长会议，验证会话已退出；未打印或写入真实码。随后已按用户授权向 AIDevSkyVision 发出协作者邀请，状态为待接受；已创建并核对 Gmail 提交草稿，署名高捷利，包含私下评审访问码，未发送邮件。

- 当前最近发布功能代码为 `d508489`，文本模型已通过真实调用验收并切换为 GPT-6.1 Terra；发布版本 `81bfc9d8-173a-42ef-824f-dce432be0793`，云端绑定已确认。部署前类型检查、构建和 59 项测试通过。单段说话人名称覆盖、恢复原间距并优化播放图标对齐、转写跟随/暂停同步均已发布，0007 已迁移；模型仍为 Terra，旧会议不会自动重跑。
- `.dev.vars` / `.env`、`.local-test/`、`.wrangler/`、`dist/` 和依赖目录不进入 Git；只保留无真实密钥的配置示例。
- 真实评审访问码只放私下提交邮件。不要将包含本地配置、验收凭据或数据库的整个项目目录打包发送；交付通过 Git 跟踪的源代码与公开音频下载链接。
- 2026-11-10 本地检查：待提交及跟踪文件、304 个历史 Git blob、当前前端构建资源均未匹配到已知本地 API/R2 凭据、测试访问码或会话值；敏感目录未被跟踪，无超过 5 MiB 的待提交文件。本记录描述该次检查范围，不代替后续新增文件的复查。

README 应包含配置、启动、运行、Cloudflare 部署步骤、服务与模型选择理由、完成与未完成功能、关键取舍。不得包含真实 API Key。

来源：[Submission](https://github.com/AIDevSkyVision/meeting-assistant-take-home/blob/main/SUBMISSION.md)。

素材筛选、格式与记录模板参见 [音频约定](audio.md)。

## 实时助手发布补充（2026-11-11）

可选实时助手已推送部署，0008 已迁移，线上短音频、问答、TTS 和网页连接已核对。真实设备与会议室测试仍待用户完成。上方仓库邮件模板已更新；Gmail 中此前建立的旧草稿尚未同步此次新增功能，待用户验收后再更新，邮件仍未发送。
