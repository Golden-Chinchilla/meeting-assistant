# 语言验收素材与许可

`language-cases.json` 记录两个真实录音素材及三种运行配置。音频不提交 Git，准备脚本将其保存到 `.local-test/language-audio/`。

- **AliMeeting**：Alibaba Group，Yu et al., *M2MeT: The ICASSP 2022 Multi-Channel Multi-Party Meeting Transcription Challenge* (2022)。[数据及推荐引用](https://www.openslr.org/119/)，[原始评测集](https://speech-lab-share-data.oss-cn-shanghai.aliyuncs.com/AliMeeting/openlr/Eval_Ali.tar.gz)。使用其中 `R8001_M8004_MS801.wav` 的前 240 秒、第一个远场通道，转换为单声道 16 kHz PCM WAV。只流式读取归档所需前缀，不下载整个评测集。
- **ASCEND**：Holy Lovenia et al., HKUST CAiRE，*ASCEND: A Spontaneous Chinese-English Dataset for Code-switching in Multi-turn Conversation* (LREC 2022)。[论文](https://aclanthology.org/2022.lrec-1.788/)，[固定数据版本](https://huggingface.co/datasets/CAiRE/ASCEND/tree/737e9800ae31be9932ba8464c80366559bd28424)。使用同一体育讨论中 Speaker 17（test）和 Speaker 18（train）的 session 2，按公开文件名中的原始时间戳放回 0–240 秒，保留 90 段标注发言，分别以 0.5 增益混为单声道。未标注的背景保持静音，不改变话轮顺序、不生成新语音。**这是由公开片段还原的同一对话，不是原始连续整场录音。**

两个数据集均标注 **[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)**。上述裁剪/混音是修改后的测试衍生素材；若分享音频及相应衍生标注，须保留来源、修改说明及相同许可。项目代码许可与语料许可分别处理。

ASCEND 的 `session_id` 在不同说话人配对间重复，且数据集按说话人拆分。不得简单把 test 集的 Speaker 3 和 17 混在一起当作同一会议。脚本明确选取 17/18 这对的相邻原始标注和时间轴，并从两个 split 获取他们的音频。

## 准备

需要 ffmpeg 和一个可删除的 Python 虚拟环境；它们只用于准备测试素材，应用运行不需要 Python。

```bash
python3 -m venv .local-test/audio-tools
.local-test/audio-tools/bin/pip install -r scripts/language-fixtures-requirements.txt
.local-test/audio-tools/bin/python scripts/prepare-language-fixtures.py
```

需要下载约 452 MiB 的两个 ASCEND Parquet 文件，以及 AliMeeting 归档的所需前缀。脚本验证 Parquet 的 SHA-256，生成两个 WAV 和参考标注；已下载的文件会复用。ffmpeg 容器元数据可能随版本不同，因此脚本将实际 WAV 的完整 SHA-256 回写清单。恢复已开始的验收时不得替换原音频。

## 运行

常规自动测试保持 `ALLOW_LOCAL_PROCESSING=false`。只有在确认需要付费测试后，在本地 `.dev.vars` 显式设为 true，重启 `pnpm dev`，再运行：

```bash
RUN_PAID_ACCEPTANCE=1 node scripts/test-language-meetings.mjs
.local-test/audio-tools/bin/python scripts/inspect-language-results.py
```

本地通过后，才提交推送、迁移部署。之后对线上运行：

```bash
RUN_PAID_ACCEPTANCE=1 node scripts/test-language-meetings.mjs --production --case alimeeting-zh
RUN_PAID_ACCEPTANCE=1 node scripts/test-language-meetings.mjs --production --case ascend-mixed-two-speakers
```

第二条线上测试明确提供已知人数 2；本地清单还保留了自动识别的基线，不掩盖自动多分组的结果。支持 `--case ID` 选单例，`--upload-only` 准备录音后从页面启动；`--label context-review` 创建单独的对照会议并保留旧运行，重复同一标签会恢复原运行。对已知年龄歧义的中文样本可加 `--check-deferred-range` 检查确认项不含争议年龄范围。脚本复用保存在 `.local-test/language-acceptance-{local|production}.json` 的访问码及任务，不重复处理已完成会议。失败不会自动新建付费转写，须先检查错误，再显式 `--retry`。生产首次运行优先沿用原英语长录音验收空间，使同一访问码可查看多种语言样本。访问码不会打印或提交。
