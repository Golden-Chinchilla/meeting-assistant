# 提交与验收清单

## 仓库与时间

- 使用原仓库的 Use this template 创建自己的 Private 仓库。
- 邀请 `AIDevSkyVision` 为 collaborator。
- 收到作业后 2 天内提交；原文建议投入 1–2 小时，允许部分完成，但必须说明缺失和取舍。
- 保留工具自动添加的 Git co-author attribution。
- 已从模板创建私有仓库 `Golden-Chinchilla/meeting-assistant` 并关联本地。当前线上支持身份、会议历史、上传/录音与回放；已接入转写、说话人和双语纪要，已完成编辑同步与整站国际化，评审邀请与提交邮件尚未执行。

## 完整音频测试

- [x] 自己找到约 90 分钟的多人录音，确认来源、许可和实际时长
- [x] 使用整段音频跑通上传、转写、双语纪要、保存与回放
- [x] 对照人工转写抽查说话人、重点、决策、负责人和期限；存在的识别/分类风险见验收记录
- [x] 编辑任一语言后验证另一版本同步（见编辑验收记录）
- [x] 独立会话输入相同访问码，验证历史与回放（实际手机/电脑真机组合仍待补测）
- [x] 记录实际时长、文件大小、处理耗时、模型、错误与已知限制
- [x] 提供原始音频附件或评审可下载链接

可从 [ICSI](https://groups.inf.ed.ac.uk/ami/icsi/download/) 或 [AMI](https://groups.inf.ed.ac.uk/ami/corpus/) 筛选素材，本次已选定 Btr002 完整混音（88 分 38.904 秒），结果见 [验收记录](acceptance.md)。按来源许可署名。另备短的中文和中英混说样本检查语言覆盖。音频用于功能测试，不用于模型训练。

## 邮件材料

发送至 `aidevelopment@skyvisioninsurance.com`：

- [ ] 私有仓库链接及 README 直达链接
- [ ] Cloudflare 应用 URL
- [ ] 可查看已保存历史会议的访问码
- [ ] 约 90 分钟原始多人音频文件或下载链接
- [ ] 露脸且不超过 2 分钟的介绍视频（原文推荐 Loom）

README 应包含配置、启动、运行、Cloudflare 部署步骤、服务与模型选择理由、完成与未完成功能、关键取舍。不得包含真实 API Key。

来源：[Submission](https://github.com/AIDevSkyVision/meeting-assistant-take-home/blob/main/SUBMISSION.md)。

素材筛选、格式与记录模板参见 [音频约定](audio.md)。
