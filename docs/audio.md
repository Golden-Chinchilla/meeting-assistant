# 音频上传、录音与回放

当前已在本地和 Cloudflare 实现文件上传、可恢复分片、浏览器录音暂存、原始录音保存与鉴权回放。保存录音后点击处理才调用 AI；转写与双语纪要见 [处理文档](processing.md)。

## 格式与大小

| 输入 | 容器/编码 | 场景 |
| --- | --- | --- |
| 上传 | MP3 | 常见压缩录音 |
| 上传 | WAV / PCM | 公开会议数据及无损录音 |
| 上传/录音 | M4A 或 MP4 音频 / AAC | 手机及支持该组合的浏览器 |
| 上传/录音 | WebM / Opus | 支持该组合的浏览器 |

单文件 44 字节至 1 GiB，文件选择时检测浏览器能否读取音频元数据并排除含视频画面的文件。时长信息用于展示，不作为模型推理依据。WebM 未写入总时长时允许时长为空；录音时长由采集计时提供。服务端在合并后检查真实对象大小与容器头，不能仅用扩展名或 Content-Type 判断。

服务端当前只校验容器签名，不进行完整音频解码/编解码器鉴定；损坏音频可能通过容器检查，播放失败会提示下载原文件。四类样本已在 Chromium/线上验证，Safari/其他设备兼容性仍需验收。FLAC、Ogg 及视频提取不在当前支持范围。超长时长元数据（超过 24 小时）会被拒绝。

## 上传流程与恢复

1. 在当前用户的会议详情中选择文件，浏览器先检测元数据。
2. 点击上传时按 8 MiB 块计算整份文件的增量 SHA-256 指纹，不把完整音频读入内存。
3. 服务端创建或恢复该会议的上传会话，R2 原生绑定创建 multipart upload。
4. 生产后端用 aws4fetch 生成限定对象、上传 ID、分片号及 Content-Length 的 15 分钟 SigV4 URL；浏览器 XHR 直接 PUT 到 R2，并提交 ETag 回执。
5. 本地开发仅在 localhost + APP_ENV=development 下改用鉴权 PUT 流式写入模拟 R2，不依赖云端密钥。每个入口上限为 8 MiB，不完整读取录音到 Worker 内存。
6. D1 保存已确认分片。每个分片自动尝试最多三次；可暂停、继续。刷新后重新选择同一文件，以整份指纹、文件名和大小匹配并跳过已确认分片。
7. 回执齐全后后端合并，确认实际大小和容器头，再写入会议音频元数据，状态显示“已保存 · 待转写”。用户点击处理后进入真正的 Workflows 后台任务。

完成是可重试的：R2 已完成但 D1 未写入时优先读取已生成对象；同一已保存文件的重复请求返回已有结果，不覆盖其他文件。合并中断时可重试确认保存。不同文件必须先取消旧任务，已保存录音须先移除才能替换。

取消会终止 multipart 并清理会话/回执，将会议恢复为草稿；原始本地文件与暂存仍保留。尚未完成的分片也受桶默认 7 天自动终止规则兜底；当前没有单独的上传过期清扫任务，超期会话需用户取消重建。

## 浏览器录音

- 普通入口调用 getUserMedia，需要用户授权，必须 HTTPS 或 localhost。
- 用 MediaRecorder.isTypeSupported 选择 WebM/Opus 或 MP4/AAC，每秒写入 IndexedDB，按当前用户和会议分组。
- 停止后在“本地暂存录音”点击“使用此录音”，再上传保存。成功保存后删除对应暂存，避免重复占空间。
- 刷新后可恢复已经写入浏览器的数据；关闭页面或设备错误可能丢失最后尚未写入的数据块。异常中断录音明确标记为可能不完整，用户可选择上传后回听。
- 切换会议/退出会停止录音并保留已写入片段；尚未上传的暂存不会在其他设备出现。清理浏览器数据会删除它。
- 读取暂存时根据位置索引只拼装当前 8 MiB 分片，不把整场录音转成内存中的 File；不能将每秒 MediaRecorder 块当作独立音频文件上传。
- 拒绝麦克风权限、设备错误、存储配额不足有错误提示。当前未实现服务端实时接收录音。

本地开发测试入口 `?syntheticMic=1` 仅在本地开发生效，用合成音源代替物理麦克风，仍运行真实 MediaRecorder 和 IndexedDB；生产构建排除此逻辑。自动验证不代表已验证用户的真实设备权限。

## 私有回放与移除

`GET/HEAD /api/meetings/:id/audio` 每次校验会话和归属，从 R2 流式读取。支持单段 bytes Range、后缀范围、206/416、ETag 和 If-Range。桶未开放公共访问；其他用户拿到会议 ID 也无法回放。

当前仅“已保存 · 待转写”的录音允许移除；删除 R2 对象后清除元数据，保留会议草稿。移除有确认步骤。处理中的录音与不为空的会议不能直接删除；完整结果清理策略仍待实现。

## API

以下接口均要求当前用户会话，写请求需同源 Origin；对象 key、原生 uploadId 不在普通 API 响应中暴露。

| 方法与路径（前缀 /api/meetings） | 用途 |
| --- | --- |
| GET /:id/upload | 当前任务和已确认分片 |
| POST /:id/upload | 创建/恢复，输入 name/size/durationMs/fingerprint |
| POST /:id/uploads/:uploadId/parts/:part/sign | 获取该分片上传地址 |
| PUT /:id/uploads/:uploadId/parts/:part | 仅本地开发的流式上传 |
| POST /:id/uploads/:uploadId/parts/:part/receipt | 保存 ETag 回执 |
| POST /:id/uploads/:uploadId/complete | 校验、合并并持久化录音 |
| DELETE /:id/uploads/:uploadId | 取消未完成上传 |
| GET 或 HEAD /:id/audio | 鉴权回放/读取 |
| DELETE /:id/audio | 移除已保存且尚未处理的录音 |

CORS 配置见 `config/r2-cors.json`；签名密钥在 Workers Secrets，前端只收到单个分片的短期权限，不会收到 S3 密钥。

## 已完成验证（2026-11-10）

- 本地 23 项身份/音频集成检查：会话隔离、输入校验、续传、取消、重复完成、Range、移除、伪造容器拒绝等。
- 一份 90 分钟合成 PCM WAV（8 kHz 单声道，约 86.4 MB）完整通过本地分片、合并和流式下载，SHA-256 一致。这只是传输测试，不是作业要求的多人会议录音。
- 真实云端 MP3/WAV/M4A/WebM 样本：签名 PUT、CORS、Workers 原生合并、私有回放、范围读取和字节一致性通过，脚本生成的测试录音已清理。
- 浏览器本地：MediaRecorder 合成音录制、IndexedDB 刷新恢复、上传、回放通过；真实 WAV 文件选择与保存通过。
- 线上真实浏览器：MP3 文件选择、XHR R2 直传、回放通过。
- 补充完成本机桌面 Safari 线上 WAV 回放，以及本地 WebM 合成音录制、暂存刷新恢复、上传与回放，见 [设备验收](device-acceptance.md)。用户物理麦克风授权与收音、实际手机硬件仍待验证。真实长录音、ASR 及双语纪要验证见 [验收记录](acceptance.md)。

## 本次提交素材

本次采用用户指定的《The KK Show 317 — 變成好萊塢大咖 Atsuko Okatsuka》，完整 92 分 14.616 秒，多人中英混说；本地文件与官方音频帧核对一致，下载链接、版权署名与证据范围见 [素材记录](kk-show-317-acceptance.md)。音频仅在本机和用户上传的私有 R2 中，不提交 Git。

## 早期补充与备选素材

优先 [ICSI 下载页](https://groups.inf.ed.ac.uk/ami/icsi/download/)，选择单场多人会议的 Headset mix WAV；有人工转写可用于抽查，不能作为应用转写输入伪装成模型结果。备选 [AMI](https://groups.inf.ed.ac.uk/ami/corpus/)。两者公开发行采用 CC BY 4.0，按 [发行页](https://groups.inf.ed.ac.uk/ami/) 保留作者、来源和许可。

早期补充验收选定 Btr002 88 分 38.904 秒完整混音，详见 [验收记录](acceptance.md)；英文长会议之外，另备中文与中英混说短样本。

## 参考

- [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
- [aws4fetch on Workers](https://developers.cloudflare.com/r2/examples/aws/aws4fetch/)
- [签名 URL](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
- [MediaRecorder 格式检测](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static)
