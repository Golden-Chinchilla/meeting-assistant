# 本次提交素材：The KK Show 317

本次作业提交使用用户指定的完整音频 `kk-show-317-atsuko-92m14s-audio.mp3`。它与早期 ICSI 英语会议验收是两份不同素材，不能混用链接、时长、版权或处理数据。

## 原始来源

- 节目：**The KK Show 317 — 變成好萊塢大咖 Atsuko Okatsuka**。
- 发布方：百靈果 News / Bailingguo News；官方 RSS 发布日期为 2025-07-15。
- [节目官方页面](https://open.firstory.fm/story/cmjaz5bi1002zhdvp4ywo45pg)。
- [官方 MP3 下载](https://file.cdn.firstory.me/Record/cmjaz594i0000hdvpdpnd4fw8/cmjb1ymi9001h7s7be2p2879a.mp3)。
- [节目 RSS](https://feed.firstory.me/rss/user/cmjaz594i0000hdvpdpnd4fw8) 中该集 enclosure 指向上述音频。
- 多人中英混说访谈；它不是 ICSI 数据集录音，也不是公司内部业务会议。

公开收听/下载不等于开放许可。本集 RSS 的 copyright 为 Bailingguo News；不套用 ICSI 的 CC BY 4.0 标记。项目通过官方源链接交付和署名，不将大型音频提交 Git。

## 本地文件核对（2026-11-11）

用户电脑文件：`/Users/jieli/Downloads/kk-show-317-atsuko-92m14s-audio.mp3`。评阅者使用官方下载链接，不依赖这个本地路径。

| 项目 | 实测 |
| --- | --- |
| 格式 | MP3 |
| 时长 | 5534.615510 秒，即 **92 分 14.616 秒** |
| 文件大小 | 66,415,953 bytes，约 63.34 MiB |
| 文件 SHA-256 | `088b3f67fabab475eaa268dc73af40fb8a1e163c14d20f3bb007699817a72eca` |
| 音频帧有效载荷大小 | 66,415,386 bytes |
| 音频帧 SHA-256 | `e73537c4700562f703970032aa13eb0a911d513266f5347abe5b5703e4c8668d` |

当前官方 MP3 HEAD 返回 200、audio/mpeg，文件为 66,464,828 bytes。其整体大小与本地文件不同，不能称整文件字节一致；经 ffmpeg 不重新编码提取完整音频帧后，大小和 SHA-256 与本地文件完全相同。提交链接与用户文件的音频有效载荷一致。

## 测试状态与证据范围

用户已将这份约 92 分钟录音上传线上，并提供“已完成”会议界面、转写、双语纪要及回放相关截图。本次纠正材料时核对本地文件及官方源，没有重新执行收费转写，也不编造该场处理耗时、费用或逐句人工准确率。

提交邮件中的用户指定访问码保留不变；查看其中与本文件对应的已完成会议。该码不写入仓库。语音识别和说话人分组仍可能有误，需要结合原音频核对；已完成会议问答目前不支持，会中助手需新建会议录音后开启。

[早期 ICSI 补充验收](acceptance.md) 保留其原有数据、许可、费用和人工抽查记录。那些指标只属于 ICSI，不能移作本集指标。
