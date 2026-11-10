# 音频来源、格式与验收约定

本文为实现计划，当前尚未实现上传、录音或回放。

## 原作业与实现范围

原作业要求支持音频文件上传与浏览器录音，未指定扩展名。以下格式是本项目拟定的第一版支持范围，需在实现后用真实文件验证转写和回放。

| 输入 | 格式 / 编码 | 用途 |
| --- | --- | --- |
| 上传 | MP3（MPEG audio） | 常见压缩录音 |
| 上传 | WAV（PCM） | 公开会议数据及无损录音 |
| 上传 | M4A（AAC） | 手机录音 |
| 上传/录音 | WebM（Opus） | 支持该组合的浏览器录音 |
| 上传/录音 | MP4 音频（AAC） | 支持该组合的浏览器录音；第一版仅收音频文件 |

录音使用 `MediaRecorder.isTypeSupported()` 按能力选格式，文件名、Content-Type 与实际编码一致。扩展名不是编码保证；需校验文件大小、允许的容器/编码并处理无法解码的文件。不能仅靠 HTML accept 或客户端 MIME 判定安全性。

FLAC、Ogg/Opus 等可后续扩展。转写供应商支持某格式不代表所有目标浏览器均能直接回放；第一版需验证目标浏览器，必要时保留原文件并在 Cloudflare 上生成兼容播放副本，或明确缩小支持范围。不能接受上传后才永久无法播放。

文件大小及时长上限待上传方案实现后确定并公布，必须覆盖完整约 90 分钟测试文件。长 WAV 可超过普通单请求大小，使用 R2 分片直传，不完整加载进 Worker 内存。录音需增量保存/上传，按序重建同一原始文件。

## 公开测试素材

优先来源：[ICSI 下载页](https://groups.inf.ed.ac.uk/ami/icsi/download/)。选择单场会议，下载 Headset mix（单份混音 WAV），而不是每个说话人的独立声道。ICSI 同时提供人工转写，可用来抽查，不作为应用转写输入或伪装成模型输出。

备选：[AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/)。两者公开发行使用 CC BY 4.0，使用时保留作者、来源与许可信息；参见 [发行页](https://groups.inf.ed.ac.uk/ami/)。

尚未选定具体会议，也未下载或核实任何单场文件的时长。下载后用媒体元数据工具核实接近 90 分钟，记录实际秒数并完整测试。不能把数据集总时长当单场时长，也不通过重复或拼接短音频冒充自然长会议。

英文长会议用于长流程验收；另外准备中文与中英混说短样本验证语言覆盖。

## 每份测试素材记录

- 会议/文件 ID、下载页面及可访问的原音频链接
- 来源作者、许可、署名和是否做过转换
- 实际时长、大小、容器、编码、采样率、声道数
- 语言、预期说话人数（已知时）
- 完整运行的会议 ID、模型、耗时、费用、失败/重试记录
- 说话人、转写、纪要、双语同步及回放抽查结果

## 参考

- [AssemblyAI 支持的格式](https://support.assemblyai.com/articles/2616970375-what-audio-and-video-file-types-are-supported-by-your-api)
- [MediaRecorder 格式检测](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static)
