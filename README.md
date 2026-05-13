# Telegram Timeout

用 Telegram TDLib 监听「私聊」新消息：如果新消息在指定时间内（默认 120 秒）仍未读，自动发邮件提醒。

## 解决什么问题

面向国内用户的使用场景：在科学上网偶发断线、Telegram 通知不稳定等情况下，用“邮件二次提醒”兜底，避免错过关键私聊消息（比如客户咨询/合作沟通等）。

## 部署前准备

### 1) 申请 Telegram API

需要 `api_id` / `api_hash`（不是 bot token）：

- 打开 https://my.telegram.org
- 登录后创建应用（API development tools）
- 拿到 `api_id` 和 `api_hash`

### 2) 准备 SMTP

你需要一个可用的 SMTP 账号（企业邮箱 / Gmail SMTP / 邮件服务商等），用于发提醒邮件。

## 本地运行

### 1) 安装依赖

```bash
pnpm install
```

### 2) 配置环境变量

复制 `.env.example` 为 `.env` 并填写：

```bash
TELEGRAM_API_ID=
TELEGRAM_API_HASH=

UNREAD_TIMEOUT_MS=120000
TDLIB_DATABASE_DIR=tdlib/database
TDLIB_FILES_DIR=tdlib/files

SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=

ALERT_EMAIL_TO=your@gmail.com
```

说明：

- `UNREAD_TIMEOUT_MS`：未读超时时间（毫秒），默认 120000（120 秒）
- `TDLIB_*_DIR`：TDLib 本地持久化目录（建议保留默认并确保有写权限）
- `ALERT_EMAIL_TO`：提醒邮件收件人

### 3) 启动（开发模式）

```bash
pnpm start:dev
```

首次启动会要求你在命令行交互式登录 Telegram：

- 输入手机号（含国家区号，例如 `+8613xxxxxxxxx`）
- 输入短信 / Telegram App 收到的验证码
- 如果账号开启了 2FA，会提示输入 2FA 密码（输入会以 `*` 显示）

登录成功后，TDLib 会把会话写入 `tdlib/`，下次启动通常不需要重复登录。

## 服务器部署（推荐方式）

以下示例以 Linux 服务器为例。

### 1) 拉取代码并安装依赖

```bash
git clone <your-repo-url>
cd telegram-timeout
pnpm install
pnpm run build
```

### 2) 配置 `.env`

在项目根目录创建 `.env`（参考 `.env.example`），确保：

- 有效的 `TELEGRAM_API_ID / TELEGRAM_API_HASH`
- SMTP 配置完整
- 项目目录对运行用户可读写（尤其是 `tdlib/`）

### 3) 首次登录（必须在有交互的终端执行一次）

```bash
pnpm start
```

按提示完成手机号 / 验证码 / 2FA 登录。成功后会生成 `tdlib/` 本地数据。

### 4) 用 systemd 守护进程（可选）

创建 `/etc/systemd/system/telegram-timeout.service`：

```ini
[Unit]
Description=telegram-timeout
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/telegram-timeout
ExecStart=/usr/bin/node /opt/telegram-timeout/dist/main.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

启用并启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable telegram-timeout
sudo systemctl start telegram-timeout
sudo systemctl status telegram-timeout
```

提示：

- 第一次 systemd 启动前，建议先手动运行 `pnpm start` 完成登录，确保 `tdlib/` 已生成
- 如果你希望 systemd 运行时也能读取 `.env`，可以在 Service 里加 `EnvironmentFile=/opt/telegram-timeout/.env`

## 常见问题

### 1) 为什么 username 显示 `(none)`？

Telegram 的 `@username` 是可选项，很多用户没有设置。项目会尝试从 TDLib 的新/旧字段读取用户名，如果对方没有 `@username`，就会显示 `(none)`，这是正常情况。

### 2) 这个项目会监听群消息吗？

不会。只监听私聊（含 Secret Chat），避免群消息产生大量误报。

## License

MIT
