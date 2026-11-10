# 数据库迁移

`0001_identity_and_meetings.sql` 创建 users、sessions、auth_rate_limits 和 meetings，并建立查询索引、用户外键和会议状态约束。

首次运行 `pnpm db:migrate:local`，仅操作本地 D1。后续迁移继续使用递增编号，不修改已应用的迁移。
远端迁移使用 `pnpm db:migrate:remote`，会修改线上数据库，应先确认目标账号与环境。当前远端数据库已创建并应用 0001 迁移。

`0002_audio_uploads.sql` 添加录音元数据、上传会话及分片回执表。本地和远端均已应用。

当前本地与线上均已应用 0001–0006；`0006_speaker_names.sql` 添加会议内说话人显示名及版本。后续新增迁移仍按本地验证、Git 推送、远端增量迁移、部署与线上验证的顺序执行。

`0007_segment_speaker_names.sql` 添加按稳定发言 ID 保存的单段显示名覆盖及版本，仅已应用本地。线上发布本功能前须先执行远端迁移；null 表示继承整组名称，清空后仍保留版本防止旧写入。
