// Source-language keys keep UI copy readable; meeting content is never passed through this catalogue.
export const english: Record<string, string> = {
  "正在听取问题": "Listening to your question",
  "正在播报": "Speaking",
  "会中助手": "Meeting assistant",
  "未连接": "Not connected",
  "正在连接…": "Connecting…",
  "正在听取讨论": "Listening to discussion",
  "连接已断开": "Disconnected",
  "同一会议室，一台设备收音。先开始麦克风录音，再开启助手；已上传文件使用会后转写。": "One room, one microphone. Start recording before enabling the assistant. Uploaded files use post-meeting transcription.",
  "无法读取会中助手，请重试。": "Could not load the meeting assistant. Please retry.",
  "会中助手尚未启用，请按项目文档配置本地开关与服务密钥。": "The meeting assistant is disabled. Configure the local switch and service credentials as described in the project docs.",
  "关闭助手": "Turn off assistant",
  "重新连接助手": "Reconnect assistant",
  "开启会中助手": "Enable meeting assistant",
  "语音唤醒": "Wake phrase",
  "自动播报": "Read replies aloud",
  "唤醒词：“你好会议助手”或“Hey Meeting”，稍作停顿再提问。回复是 AI 建议，不代表会议已确认的决策。": "Say “你好会议助手” or “Hey Meeting”, pause briefly, then ask your question. Replies are AI suggestions, not confirmed meeting decisions.",
  "最近听到的讨论": "Recent discussion heard",
  "等待现场发言…": "Waiting for discussion…",
  "向会中助手提问": "Ask the meeting assistant",
  "例如：刚才还有哪些问题没有解决？": "For example: What questions are still unresolved?",
  "正在思考…": "Thinking…",
  "提问": "Ask",
  "语音提问": "Ask by voice",
  "取消提问": "Cancel question",
  "请说出问题，停顿后自动提交；也可取消后输入文字。": "Ask your question, then pause to submit. You can also cancel and type it.",
  "AI 正在播报，麦克风暂不收音；停止后继续。": "AI is speaking. Microphone input is muted until playback stops.",
  "停止播报": "Stop speaking",
  "取消播报": "Cancel speech",
  "正在生成语音…": "Generating speech…",
  "正在根据已听到的讨论生成建议…": "Preparing a suggestion based on the discussion heard so far…",
  "AI 建议记录": "AI suggestions",
  "播放回复": "Play reply",
  "这次提问未成功，可重新提问。": "This question failed. You can ask again.",
  "回复尚未完成，可稍后刷新查看。": "The reply is not ready. Refresh later to check.",
  "仅使用连接期间已听到的讨论；断网不补录上下文，刷新需重新开启。现场录音仍需停止后上传保存。": "Only discussion heard while connected is used. Gaps are not backfilled; reconnect after refreshing. Stop and upload the local recording to save the meeting audio.",
  "没有听到完整问题，请再试一次或输入文字。": "No complete question was heard. Try again or type your question.",
  "语音播放失败，文字回复已保留，可点击重播。": "Speech playback failed. The text reply is saved; you can play it again.",
  "浏览器阻止了自动播放，请点击回复旁的播放按钮。": "Autoplay was blocked. Click the play button beside the reply.",
  "网络跟不上实时收音，已断开助手；原始录音仍在暂存。": "The network cannot keep up with live audio. The assistant disconnected; the recording is still being saved locally.",
  "实时收音已暂停，请保持页面在前台并重新连接。": "Live audio capture paused. Keep this page in the foreground and reconnect.",
  "连接会中助手失败，请稍后重新连接。": "Could not connect to the assistant. Please reconnect later.",
  "实时转写暂时不可用，原始录音仍在暂存。": "Live transcription is unavailable. The original recording is still being saved locally.",
  "助手连接已断开，原始录音继续暂存。重连期间的发言不会补入实时上下文。": "Assistant disconnected. Recording continues locally; speech during the gap is not added to live context.",
  修改范围: "Apply to",
  "仅这段发言 {v0}": "Only utterance {v0}",
  "所有说话人 {v0}": "All speaker {v0} labels",
  "仅修改这段发言，不影响其他段落。清空后沿用整组名称。": "Changes only this utterance. Clear to inherit the group name.",
  "更新同编号标签；单独修改过的段落保留自己的名称。清空后恢复原编号。": "Updates this speaker's labels, preserving individual overrides. Clear to restore the original speaker ID.",
  跟随播放: "Follow playback",
  "正在播放发言 {v0}": "Playing utterance {v0}",
  "已暂停在发言 {v0}": "Paused at utterance {v0}",
  "暂停发言 {v0}": "Pause utterance {v0}",
  点击段落开始播放: "Select an utterance to play",
  "浏览列表时已暂停跟随，点击可恢复": "Following paused while browsing. Enable to resume.",
  修改说话人名称: "Rename speaker",
  "本场会议内所有对应标签将统一更新。清空名称可恢复原编号。": "Updates all matching labels in this meeting. Clear the name to restore the original speaker ID.",
  "请关闭后重新打开，核对最新名称。": "Close and reopen to review the latest name.",
  "说话人名称已有更新，请刷新后重试。": "The speaker name has changed. Refresh and try again.",
  回到顶部: "Back to top",
  顶部: "Top",
  "播放发言 {v0}": "Play utterance {v0}",
  调整原话面板宽度: "Resize source panel",
  暂停此段: "Pause this segment",
  "文字进度按发言时长估算，非逐词对齐": "Text progress is estimated from segment duration, not word-aligned",
  "调整会议列表宽度": "Resize meeting list",
  "拖动调整宽度，双击恢复默认": "Drag to resize; double-click to reset",
  "说话人数（可选）": "Speaker count (optional)",
  自动识别: "Detect automatically",
  "仅在确定人数时设置；不确定请保留自动。":
    "Set only when certain. Otherwise leave automatic detection on.",
  "本地测试音频发送失败，原录音已保留，可以继续处理。":
    "Local test audio upload failed. The recording is kept; you can continue processing.",
  "本地付费验收未开启，原录音已保留。":
    "Paid local acceptance is disabled. Your recording is kept.",
  另一语言快照: "Snapshot in the other language",
  "保留原始纪要、人工保存和翻译记录，按当次操作语言展示；可展开另一语言快照。":
    "Original notes, edits, and translations are shown in the language of each operation. Expand a record to see its other-language snapshot.",
  "正在打开会议空间…": "Opening your workspace…",
  重新连接: "Reconnect",
  "网络连接失败，请检查网络后重试。":
    "Connection failed. Check your network and try again.",
  "请求失败，请稍后重试。": "Request failed. Please try again.",
  "暂时无法完成操作，请稍后重试。":
    "Unable to complete this action. Please try again.",
  "分片上传失败，请检查网络后重试。":
    "Part upload failed. Check your connection and retry.",
  "分片上传超时，可以重试。": "Part upload timed out. You can retry.",
  "分片上传未成功，请重试；持续失败请检查存储权限。":
    "Part upload failed. Retry, or check storage permissions if it persists.",
  "未收到上传回执，请检查 R2 CORS 是否暴露 ETag。":
    "No upload receipt received. Check that R2 CORS exposes ETag.",
  "音频格式不支持、文件为空或超过 1 GiB。":
    "Unsupported audio, empty file, or file exceeds 1 GiB.",
  "未创建上传任务，请重试。": "Upload could not be created. Please retry.",
  "请先取消旧上传任务，再重试。": "Cancel the previous upload before retrying.",
  "支持 MP3、WAV、M4A、MP4 音频、WebM，文件不能超过 1 GiB。":
    "Use MP3, WAV, M4A, MP4 audio, or WebM, up to 1 GiB.",
  "无法读取音频信息，请确认文件有效并可在此浏览器播放。":
    "Cannot read audio metadata. Check that the file plays in this browser.",
  "此文件无法在当前浏览器播放，请使用 MP3、PCM WAV 或 AAC 音频。":
    "This browser cannot play this file. Use MP3, PCM WAV, or AAC audio.",
  "目前仅支持音频文件，请先提取视频中的音轨。":
    "Audio files only. Extract the audio track from your video first.",
  "无法确认有效音频时长，请转换为标准 MP3 或 WAV 后重试。":
    "Cannot determine the duration. Convert to standard MP3 or WAV and retry.",
  "此浏览器不支持录音，请在 HTTPS 或 localhost 下使用支持录音的浏览器。":
    "Recording is unavailable. Use a supported browser on HTTPS or localhost.",
  "当前浏览器没有可用的 WebM/MP4 录音编码，请上传已有音频。":
    "No supported recording codec. Upload an existing audio file.",
  "录音-{v0}.{v1}": "Recording-{v0}.{v1}",
  "录音达到 1 GiB 限制，已停止。请检查已保存的片段。":
    "Recording stopped at the 1 GiB limit. Check the saved recording.",
  "本地存储空间不足或不可用，录音已停止；请检查已保存的片段。":
    "Recording stopped because local storage is full or unavailable. Check the saved recording.",
  "录音设备出现错误，已停止；请检查已保存的片段。":
    "Recording stopped after a device error. Check the saved recording.",
  "保存录音状态失败，请刷新检查本地暂存。":
    "Could not save recording status. Refresh and check local recordings.",
  "麦克风连接已断开，录音已停止。":
    "Microphone disconnected. Recording has stopped.",
  "麦克风权限被拒绝，请在浏览器设置中允许后重试。":
    "Microphone access denied. Allow it in browser settings and retry.",
  "无法启动录音。": "Cannot start recording.",
  "每一场讨论，": "Every conversation,",
  "都有迹可循。": "a record to return to.",
  "用一个访问码，保存和找回你的会议。":
    "Keep your meetings with a single access code.",
  "无需邮箱，在另一台设备也能继续。":
    "Continue on another device. No email needed.",
  "一个访问码，找回所有会议记录": "One access code for all your meetings",
  "从双语纪要，回到每一句原话": "From bilingual notes to the original words",
  输入访问码: "Enter your access code",
  "已有访问码？输入后即可找回历史会议。":
    "Have a code? Enter it to return to your meetings.",
  访问码: "Access code",
  粘贴你的访问码: "Paste your access code",
  "正在打开…": "Opening…",
  打开会议空间: "Open workspace",
  第一次使用: "First time here",
  "正在生成…": "Creating…",
  生成我的访问码: "Create my access code",
  "访问码相当于钥匙，请妥善保存。丢失后无法找回，也不要分享给无关人员。":
    "Your code is the key to your workspace. Keep it safe: lost codes cannot be recovered.",
  会议空间已创建: "Workspace created",
  先保存你的访问码: "Save your access code",
  "只在此处展示一次。在其他设备输入同一码，即可打开相同历史。":
    "This code is shown only once. Use it on other devices to open the same history.",
  你的访问码: "Your access code",
  已复制: "Copied",
  复制访问码: "Copy access code",
  "无法自动复制，请选中上方访问码手动保存。":
    "Cannot copy automatically. Select and save the code above.",
  "请存到自己的密码管理器或安全位置。":
    "Save it in your password manager or another safe place.",
  我已妥善保存访问码: "I have saved my access code",
  进入会议空间: "Enter workspace",
  "原始录音已保存，现在可以转写并生成纪要。":
    "Recording saved. You can now transcribe it and generate notes.",
  "上传已暂停。保留了已确认分片，点击继续上传即可重试。":
    "Upload paused. Confirmed parts are kept. Resume to retry.",
  会议录音输入与管理: "Meeting recording",
  添加会议录音: "Add a recording",
  录音文件信息: "Recording details",
  与管理: " and management",
  "· 原始录音已保存": " · Original recording saved",
  确认移除录音: "Confirm recording removal",
  "确定移除这份录音？云端原文件将被删除，会议保留为草稿。":
    "Remove this recording? The cloud file will be deleted and the meeting kept as a draft.",
  "录音已移除。": "Recording removed.",
  取消: "Cancel",
  移除录音: "Remove recording",
  "上传文件或直接录音。支持 MP3、PCM WAV、AAC M4A/MP4 和 WebM，最大 1 GiB。":
    "Upload or record audio. MP3, PCM WAV, AAC M4A/MP4, and WebM supported, up to 1 GiB.",
  选择音频文件: "Choose an audio file",
  "● 录音中": "● Recording ",
  停止录音: "Stop recording",
  "等待麦克风授权…": "Waiting for microphone permission…",
  "正在保存录音…": "Saving recording…",
  开始麦克风录音: "Record with microphone",
  "录音每秒暂存到当前浏览器；停止后在下方选择并上传。切换会议会停止录音并保留已暂存片段。其他设备只能访问已上传的录音。":
    "Recording is saved in this browser every second. Stop, then select and upload it below. Switching meetings stops recording and keeps saved parts. Other devices can only access uploaded recordings.",
  "浏览器本地存储不可用，暂存列表无法读取。上传已有文件仍可使用。":
    "Local storage is unavailable. You can still upload an existing file.",
  本地暂存录音: "Local recordings",
  " · 异常中断，仅保留已写入片段": " · Interrupted; only saved parts remain",
  "这段录音曾异常中断，内容可能不完整，上传后请回听确认。":
    "This recording was interrupted and may be incomplete. Listen after uploading to check it.",
  使用此录音: "Use recording",
  "确定删除这份浏览器本地暂存录音？未上传的内容将无法恢复。":
    "Delete this local recording? Content that has not been uploaded cannot be recovered.",
  删除本地暂存: "Delete local recording",
  "继续上传 / 重试": "Resume / retry upload",
  上传并保存录音: "Upload and save recording",
  音频上传进度: "Audio upload progress",
  " · 正在确认保存…": " · Confirming save…",
  暂停上传: "Pause upload",
  "待完成上传：": "Unfinished upload: ",
  "· 已确认": " · Confirmed parts: ",
  "个分片。刷新后重新选择同一文件可继续。":
    " parts. Reselect the same file after refreshing to resume.",
  "录音已保存。": "Recording saved.",
  重试确认保存: "Retry save confirmation",
  "上传已取消，原文件和本地暂存仍保留。":
    "Upload cancelled. Your original file and local recording are kept.",
  取消未完成上传: "Cancel unfinished upload",
  重新读取上传状态: "Reload upload status",
  "暂时无法播放，请检查网络后重试，或下载原始录音。":
    "Cannot play right now. Check your connection or download the recording.",
  会议录音播放器: "Meeting audio player",
  "录音暂时无法播放，请刷新或下载原始文件。":
    "Cannot play this recording. Refresh or download the original file.",
  暂停录音: "Pause recording",
  播放录音: "Play recording",
  会议原始录音: "Original recording",
  未知时长: "Unknown duration",
  录音播放进度: "Playback position",
  录音音量: "Volume",
  播放速度: "Playback speed",
  下载录音: "Download recording",
  草稿: "Draft",
  上传中: "Uploading",
  待转写: "Ready to transcribe",
  转写中: "Transcribing",
  生成纪要中: "Generating notes",
  已完成: "Completed",
  处理失败: "Processing failed",
  今天: "Today",
  昨天: "Yesterday",
  更早: "Earlier",
  "会议已创建。": "Meeting created.",
  关闭会议列表: "Close meeting list",
  会议导航: "Meeting navigation",
  收起会议列表: "Collapse meeting list",
  新建会议: "New meeting",
  会议记录: "Meetings",
  刷新会议历史: "Refresh meeting history",
  我的会议: "My meetings",
  "正在读取会议…": "Loading meetings…",
  重试: "Retry",
  "还没有会议。新建一场会议，上传或录制音频。":
    "No meetings yet. Create one and upload or record audio.",
  "加载中…": "Loading…",
  加载更早的会议: "Load earlier meetings",
  访问码说明: "About your access code",
  "正在退出…": "Signing out…",
  退出空间: "Sign out",
  打开会议列表: "Open meeting list",
  从一场讨论开始: "Start with a conversation",
  "上传会议录音，或直接录下你的下一场讨论。":
    "Upload a recording or record your next discussion.",
  "转写和双语纪要会保存在这里。":
    "Your transcripts and bilingual notes will be kept here.",
  "为这次讨论起个名字，之后可以随时修改。":
    "Give this discussion a name. You can change it later.",
  会议名称: "Meeting name",
  "例如：产品方案讨论": "e.g. Product planning",
  "创建中…": "Creating…",
  创建会议: "Create meeting",
  "在另一台设备输入相同的访问码，即可找回会议记录和录音。":
    "Enter the same code on another device to return to your meetings and recordings.",
  "访问码只在空间创建时展示一次。请使用你之前保存的访问码；此处无法重新查看或找回。":
    "Your code was shown only when the workspace was created. Use your saved copy; it cannot be viewed or recovered here.",
  知道了: "Got it",
  "会议名称已更新。": "Meeting renamed.",
  "会议草稿已删除。": "Draft deleted.",
  "会议状态已更新。": "Meeting status updated.",
  修改会议名称: "Rename meeting",
  删除会议草稿: "Delete draft",
  "保存中…": "Saving…",
  保存名称: "Save name",
  "确定删除“": "Delete “",
  "”？删除后无法恢复。": "”? This cannot be undone.",
  "删除中…": "Deleting…",
  确认删除: "Confirm deletion",
  编辑: "Edit",
  历史: "History",
  "人工编辑 · v": "Edited · v",
  "已保存 · 正在同步另一语言…": "Saved · Translating…",
  "修改已保存 · 翻译失败": "Edit saved · Translation failed",
  "正在启动…": "Starting…",
  重试翻译: "Retry translation",
  当前译文尚未更新: "This translation is not up to date",
  编辑中文纪要: "Edit Chinese note",
  "先保存你的修改，再自动同步另一语言。引用仍指向原始发言，人工补充请自行核对。":
    "Your edit is saved first, then translated. Sources still point to the original transcript; check any additions yourself.",
  "请填写正文，负责人和期限不能超过 200 字。":
    "Enter the note text. Owner and due date must be at most 200 characters.",
  "已去除首尾空格，请再次保存。":
    "Leading and trailing spaces removed. Save again to confirm.",
  正文: "Note text",
  "负责人（可留空）": "Owner (optional)",
  "期限（可留空）": "Due date (optional)",
  "这条纪要已有新版本。保存前请核对下方最新内容。":
    "A newer version is available. Review it below before saving.",
  最新内容: "Latest content",
  使用最新内容: "Use latest content",
  "保留草稿，基于新版本保存": "Keep draft and use new base version",
  "浏览器无法暂存草稿。关闭前请复制你的修改。":
    "Your browser cannot save this draft. Copy your changes before closing.",
  "未提交的修改仅暂存于当前浏览器。关闭窗口后可重新打开继续。":
    "Unsaved edits stay in this browser. Reopen this editor to continue.",
  关闭并保留草稿: "Close and keep draft",
  保存并同步: "Save and translate",
  编辑历史: "Edit history",
  "AI 原始结果": "Original AI result",
  人工保存: "Human edit",
  翻译同步: "Translation",
  加载更早版本: "Load earlier versions",
  "语音任务的提交结果不确定。请联系管理员核对，避免重复计费。":
    "Transcription submission is uncertain. Ask an administrator to check it before retrying.",
  "录音中未检测到可转写的语音。": "No speech detected in this recording.",
  "语音服务处理失败。请联系管理员核对原任务，或新建会议重新上传。":
    "Transcription failed. Ask an administrator to check the job, or upload in a new meeting.",
  "语音任务暂未完成，可以继续查询原任务。":
    "Transcription is still pending. Continue checking the existing job.",
  "纪要生成失败，已保留转写。继续处理会重新生成纪要。":
    "Note generation failed. The transcript is kept. Continue to regenerate notes.",
  "纪要核查暂时失败，已保存转写和草稿，可以继续处理。":
    "Note review failed. Transcript and draft are kept. You can continue processing.",
  "纪要依据核查未通过，已保存转写，可以重新生成。":
    "Source validation failed. The transcript is kept; you can regenerate notes.",
  "转写文本超过当前处理范围，请联系管理员。":
    "The transcript exceeds the processing limit. Contact an administrator.",
  主要议题: "Topics",
  确认决策: "Confirmed decisions",
  行动项: "Action items",
  待解决问题: "Open questions",
  "暂时无法播放，请使用底部播放器重试。":
    "Cannot play right now. Try the audio player below.",
  摘要: "Summary",
  负责人: "Owner",
  期限: "Due",
  "无法自动复制，请选择纪要文本后手动复制。":
    "Cannot copy automatically. Select the note text and copy it manually.",
  "正在读取转写与纪要…": "Loading transcript and notes…",
  转写与双语纪要: "Transcript and bilingual notes",
  会议内容: "Meeting content",
  纪要: "Notes",
  转写: "Transcript",
  纪要语言: "Note language",
  中文: "中文",
  纪要已复制: "Notes copied",
  复制当前语言纪要: "Copy notes in the selected language",
  录音已就绪: "Recording ready",
  处理尚未完成: "Processing incomplete",
  "转写录音、区分说话人，并整理成中英文纪要。关闭页面后，处理仍会继续。":
    "Transcribe the recording, identify speakers, and create Chinese and English notes. Processing continues after you close this page.",
  继续处理: "Continue processing",
  转写并生成纪要: "Transcribe and generate notes",
  音频与文本如何处理: "How audio and text are processed",
  "录音发送至 AssemblyAI 转写，转写文本通过 AI Gateway 发送给语言模型生成纪要。":
    "Audio is transcribed by AssemblyAI. The transcript is sent through AI Gateway to a language model to generate notes.",
  正在听取这场讨论: "Transcribing the discussion",
  正在整理双语纪要: "Preparing bilingual notes",
  "正在转写和区分说话人。": "Transcribing and identifying speakers. ",
  "转写已保存，正在生成并核查纪要。":
    "Transcript saved. Generating and reviewing notes. ",
  "你可以离开页面，稍后回来查看。": "You can leave this page and return later.",
  录音已保存: "Recording saved",
  双语纪要: "Bilingual notes",
  "处理暂时失败，已保留录音和已完成的结果，可以继续处理。":
    "Processing failed. Your recording and completed results are kept. You can continue.",
  重新读取纪要: "Reload notes",
  刷新处理状态: "Refresh processing status",
  "AI 生成，请结合录音核对": "AI generated. Check against the recording.",
  "查看依据 {v0}处": "Sources ({v0})",
  "双语纪要将在处理完成后显示。":
    "Bilingual notes will appear when processing is complete.",
  按说话人转写: "Transcript by speaker",
  段发言: "utterances",
  "自动标记可能错分。点击说话人可改名，点击段落可播放录音。":
    "Automatic labels may be inaccurate. Click a speaker to rename them, or a paragraph to play the recording.",
  "转写完成后，所有发言会按时间顺序显示在这里。":
    "Utterances will appear here in chronological order after transcription.",
  "正在读取发言…": "Loading utterances…",
  "定位发言 {v0}": "Seek to utterance {v0}",
  说话人: "Speaker ",
  加载更多发言: "Load more utterances",
  原话依据: "Source transcript",
  对应: "For ",
  关闭原话面板: "Close source panel",
  "正在查找相关发言…": "Finding related utterances…",
  选择引用发言: "Select a cited utterance",
  播放此段: "Play this segment",
  相关上下文: "Surrounding context",
  "暂时找不到这段发言，请关闭后重新打开依据。":
    "Utterance unavailable. Close and reopen the source panel.",
  收起原话: "Collapse quote",
  展开完整原话: "Show full quote",
  关闭对话框: "Close dialog",
  界面语言: "Interface language",
  编辑英文纪要: "Edit English note",
  "本地付费翻译尚未开启，修改已保存。":
    "Paid translation is disabled locally. Your edit is saved.",
  "输入格式不正确，请检查后重试。":
    "Invalid input. Check your entries and retry.",
  "访问码无效或会话已过期，请重新输入访问码。":
    "Invalid access code or expired session. Enter your code again.",
  "请求来源不受信任，请从应用页面操作。":
    "Untrusted request origin. Use the application page.",
  "会议或接口不存在。": "Meeting or endpoint not found.",
  "当前仅支持删除尚未上传录音的会议草稿。":
    "Only drafts without uploaded recordings can be deleted.",
  "请求内容过大。": "Request is too large.",
  "音频内容或格式不受支持。": "Unsupported audio content or format.",
  "服务暂时不可用，请稍后重试。":
    "Service temporarily unavailable. Please retry later.",
  "操作过于频繁，请稍后重试。": "Too many requests. Please retry later.",
  "这条纪要已有新版本。你的草稿已保留，请先核对最新内容。":
    "This note has a newer version. Your draft is kept. Review the latest content.",
  "修改已保存，后台任务启动结果待确认。请重新提交相同内容以恢复任务。":
    "Edit saved, but task startup is unconfirmed. Submit the same content again to recover.",
  "上一项翻译任务尚未结束，请稍后重试。":
    "The previous translation is still running. Please retry later.",
};
