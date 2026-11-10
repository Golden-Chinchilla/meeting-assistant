# 访问码与会议历史

## 已实现范围

本文描述身份和会议管理，数据真实存储在 D1。音频功能现已实现，参见 [音频文档](audio.md)；转写、双语纪要与 UI 国际化尚未实现。语音/语言模型不会在这些接口中被调用。

## 用户流程

- 新用户主动生成访问码（无需邮箱和密码），服务端自动创建空间并建立会话。
- 访问码由 16 个随机字节组成（128 bit），展示为四组十六进制字符；输入时忽略空格/横线、不区分大小写。
- 生成时展示一次，前端提示复制保存并勾选确认。服务端仅保存 SHA-256 摘要，不能找回明文；刷新页面会丢失该次明文展示，需及时保存。
- 已有码只用于恢复既有用户，输入无效码不会悄悄创建新用户。
- 同一服务上另一设备使用相同码恢复历史。访问码是持有者凭据，没有真人身份验证或找回机制。
- 会话使用独立 32 字节随机令牌，数据库保存摘要，有效期 30 天；不会因读取自动续期。
- 退出撤销当前设备的服务端会话并清 Cookie，其他设备保持会话。重新进入会轮换当前设备会话。

## 接口

所有写接口必须带与请求 URL origin 相同的 `Origin`，浏览器同源 fetch 会自动发送。所有 API 返回 `Cache-Control: no-store`。错误统一为 `{ "error": { "code": "...", "message": "..." } }`。

| 方法与路径 | 输入 | 行为 |
| --- | --- | --- |
| POST /api/access/codes | 空 JSON | 创建用户，返回 user 和一次性 accessCode，设置 Cookie，201 |
| POST /api/access/session | `{code}` | 验证访问码，返回 user，设置新 Cookie |
| GET /api/access/session | 会话 Cookie | 返回当前 user；未登录/过期为 401 |
| DELETE /api/access/session | 会话 Cookie（可选） | 撤销当前会话，清 Cookie，204 |
| GET /api/meetings | 可选 cursor 查询参数 | 返回当前用户 meetings 和 nextCursor；每页最多 20 条 |
| POST /api/meetings | `{title}` | 创建 draft，返回 meeting，201 |
| GET /api/meetings/:id | — | 返回所属 meeting；他人/不存在均为 404 |
| PATCH /api/meetings/:id | `{title}` | 重命名当前用户的会议 |
| DELETE /api/meetings/:id | — | 删除当前用户无录音的 draft，204；其他状态为 409 |

meeting 包含 id、title、status、createdAt、updatedAt，以及可为空的 audio 元数据（name/mime/size/durationMs），不暴露 user_id、audio_key。标题 trim 后长度 1–120，输入 Schema 拒绝额外字段，客户端不能指定归属或状态。列表按创建时间和 ID 倒序，使用 keyset cursor，不受重命名影响；修改后的旧列表可通过刷新获取最新结果。

## 安全与实现边界

- 所有会议查询和变更使用服务端会话 user_id，返回详情前不信任客户端身份。
- Cookie 具有 HttpOnly、SameSite=Strict、Path=/；HTTPS 下设置 Secure。仅为 localhost 开发使用 HTTP，正式环境必须 HTTPS。
- 写接口严格校验 Origin；JSON 请求体上限 16 KiB。未来文件上传使用独立签名路径，不通过这个 JSON 入口。
- D1 按可信 CF-Connecting-IP 的摘要执行每 15 分钟 20 次的固定窗口限制，生成码与验证码共享；超限 429 与 Retry-After。无该头的本地请求共享 local 桶。部署在 Cloudflare 时该头由平台设置，勿将此检查直接搬到不可信代理环境。
- 仅用摘要保存访问码与会话令牌；不放 localStorage，不记录到 URL 或应用日志；会话过期与限流记录在访问码请求时清理。
- 删除目前只允许空草稿。接入音频后必须扩展录音、转写、纪要的清理/归档流程，不能直接绕过此限制。
- 当前身份与会议草稿已部署并通过云端冒烟检查；录音保存与回放已实现，转写/纪要历史仍待实现。没有自动造假会议、转写或纪要。
- 所有未来模型调用确定使用 Vercel AI SDK + AI Gateway（文本）及独立 AssemblyAI 长音频适配层（语音）。

## 验证

`pnpm test:integration` 覆盖真实 HTTP 与本地 D1：匿名/跨站拒绝、Cookie、无效标题/JSON/大请求、创建与重命名、同码恢复、跨用户 GET/PATCH/DELETE 拒绝、分页、删除后跨会话不可见、退出与过期、摘要持久化、访问码限流。测试用户在 finally 中清理，会议和会话通过外键级联删除。

浏览器另验：生成码保存提示、会议草稿创建/重命名、退出重新进入、刷新持久化、删除提示取消及窄屏布局。当前界面为中文，国际化仍在阶段 4。
