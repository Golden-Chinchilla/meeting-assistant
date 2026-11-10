# 数据库迁移

`0001_identity_and_meetings.sql` 创建 users、sessions、auth_rate_limits 和 meetings，并建立查询索引、用户外键和会议状态约束。

首次运行 `pnpm db:migrate:local`，仅操作本地 D1。后续迁移继续使用递增编号，不修改已应用的迁移。
远端迁移使用 `pnpm db:migrate:remote`，会修改线上数据库，应先确认目标账号与环境。当前远端数据库已创建并应用 0001 迁移。

`0002_audio_uploads.sql` 添加录音元数据、上传会话及分片回执表。本地和远端均已应用。

当前线上已应用 0001–0005；`0006_speaker_names.sql` 添加会议内说话人显示名及版本，已在本地应用，尚未执行远端迁移。发布该功能时须先执行 `pnpm db:migrate:remote`，再部署代码。
