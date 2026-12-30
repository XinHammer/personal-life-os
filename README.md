# Personal Life OS + AI Field Guide

[English](README_EN.md) · 项目主页：[XinHammer/personal-life-os](https://github.com/XinHammer/personal-life-os) · 官网：[xinhammer.cn](https://xinhammer.cn)

一款**零运行时依赖**的自托管个人生活仪表盘与暖米纸 AI 指令手边书。基于单进程 Node.js 与内置 `node:sqlite` 运行，所有数据默认留在你自己的本地 SQLite 文件中，既支持单主人密码会话，也为外部 AI Agent 提供严格的纯 `GET` 只读摘要接口。

## 实景画廊

### `/life` 桌面端全景（四卡生活面板）

![Personal Life OS 桌面端四卡生活面板](docs/screenshots/life-desktop.png)

### `/guide` 暖米纸 AI 指令与规范库

![AI Field Guide 暖米纸提示词库](docs/screenshots/guide-desktop.png)

### 搜索过滤与 Markdown 规范全文阅读器

![AI Field Guide 搜索过滤与 Markdown 规范全文阅读器](docs/screenshots/guide-reader.png)

### 移动端竖屏适配与单主人本地登录门禁

| `/life` 移动端竖屏（零横向溢出） | `/login` 单主人本地会话登录 |
| :---: | :---: |
| ![Personal Life OS 移动端竖屏适配](docs/screenshots/life-mobile.png) | ![Personal Life OS 单主人登录页](docs/screenshots/login-desktop.png) |

## 核心特性

| 模块 | 说明 |
| --- | --- |
| `/life`（含 `/` 根入口） | 每日三项小锚点打卡与连续天数统计、睡眠与恢复演示卡片、仅百分比财务护栏、项目队列与带撤销的快捷链接抽屉 |
| `/guide` | 暖米纸风格提示词库、`/` 全局快捷键聚焦搜索、分层筛选（`All` / `Core` / `On-demand` / `Specialized`）、一键复制反馈、持久化收藏与内置 Markdown 规范阅读器 |
| 隐私与认证 | 单主人密码登录（`HttpOnly; SameSite=Strict` 签名 Cookie，生产模式自动启用 `Secure`）、本地 SQLite（WAL 模式）、纯 `GET` Bearer 只读 Agent 接口 |
| 零运行时依赖 | 生产运行仅依赖 Node.js 22.13+ 原生标准库与内置 `node:sqlite`，镜像精简、无外部数据库服务依赖 |
| 内容即文件 | 向 `content/prompts/` 或 `content/specs/` 放入 Markdown，运行 `npm run sync:guide` 即可重建索引 |
| PWA 支持 | 内置 `manifest.webmanifest` 与矢量图标 `public/assets/icon.svg`，可直接添加到桌面使用 |

> 身体恢复与财务护栏卡片默认展示明确标注的虚拟示例数据，不含任何真实健康、银行或支付账户字段；如需接入个人只读数据源，可直接扩展对应摘要接口。

## 快速开始

### 本地运行（需 Node.js >= 22.13）

```sh
npm install
cp .env.example .env
# 在 .env 中设置 OWNER_PASSWORD 与至少 24 字符的 SESSION_SECRET
npm run sync:guide
npm run build
npm start
```

Windows PowerShell 下可用 `Copy-Item .env.example .env` 复制配置模板。启动后访问 `http://127.0.0.1:3000`。SQLite 数据库默认写入 `./data/life-os.sqlite`。

### Docker Compose 运行

先在未被 Git 追踪的 `.env` 文件中配置 `OWNER_PASSWORD` 与 `SESSION_SECRET`（可选配置 `AGENT_READONLY_TOKEN`、`TIME_ZONE`），再执行：

```sh
docker compose up --build -d
```

容器内默认监听 `0.0.0.0:3000`，数据持久化挂载至命名卷 `life-os-data`（`/data`），并以非 root 用户 `node` 运行。若需在公网访问，请在前方使用反向代理终结 TLS（HTTPS）。

## 页面路由与 API 契约

### 页面路由

- `GET /`、`GET /life` — 个人生活四卡仪表盘（未登录时 `302` 跳转 `/login?next=...`）
- `GET /guide` — 暖米纸 AI 指令与规范库（未登录时 `302` 跳转 `/login?next=...`）
- `GET /login`、`POST /login`、`POST /logout` — 单主人会话登录与退出

### 会话 Cookie 鉴权接口

- `GET /api/life` — 获取当日打卡状态与连续完成天数（`{ day, checkins, streak }`）
- `POST /api/life/toggle` — 切换 `{ "habit": 0 }`（取值 `0–2`），返回最新打卡状态与连续天数
- `GET /api/guide?q=...&tier=all|core|on-demand|specialized` — 搜索已索引的提示词与工作规范
- `POST /api/guide/favorite` — 切换 `{ "id": "prompt-id" }` 的本地收藏状态

### 纯 GET 只读 Agent 接口

以下接口仅接受 `GET` 请求及 `Authorization: Bearer $AGENT_READONLY_TOKEN`：

- `GET /api/agent/life/summary` — 返回当日打卡摘要与非敏感隐私声明
- `GET /api/agent/guide/summary` — 返回已索引的提示词与规范数量

缺失或无效 Token 返回 `401`；使用 Agent Token 发起任何非 `GET` 请求返回 `403`，使用 Agent Token 访问 Cookie 写接口返回 `401` 或 `403`，确保 Agent 凭据永远无法写入或修改主人数据。

## 内容索引规范

- 在 `content/prompts/` 中添加带简易 Front Matter（`title`、`tier`、`scene`、`tags`）的 `.md` 文件；
- 在 `content/specs/` 中添加标准 Markdown 工作规范文档；
- 执行 `npm run sync:guide` 自动重新生成 `public/guide-index.json`。

## 开发与校验

```sh
npm run typecheck
npm test
npm run build
npm run verify:clean
```

## 系统架构

```mermaid
flowchart LR
  B[Browser: /life + /guide] --> S[Node.js HTTP Server]
  S --> A[Owner HMAC Session Auth]
  S --> DB[(Built-in SQLite: checkins + favorites)]
  S --> C[Indexed Markdown: prompts + specs]
  G[AI Agent Client] -->|GET + Bearer Token| S
```

## 环境变量说明

详见 [`.env.example`](.env.example)：

| 变量 | 必填 | 默认值 | 说明 |
| --- | :---: | --- | --- |
| `OWNER_PASSWORD` | 是 | — | 主人登录密码（不可保持模板占位值） |
| `SESSION_SECRET` | 是 | — | 会话签名密钥（至少 24 位随机字符串） |
| `AGENT_READONLY_TOKEN` | 否 | 空 | 纯 GET Agent 摘要接口 Bearer Token |
| `HOST` | 否 | `127.0.0.1` | 监听地址（Docker 中默认为 `0.0.0.0`） |
| `PORT` | 否 | `3000` | 监听端口 |
| `DATA_DIR` | 否 | `./data` | SQLite 数据目录（Docker 中为 `/data`） |
| `TIME_ZONE` | 否 | `UTC` | 打卡自然日计算时区（如 `Asia/Shanghai`） |

## 参与贡献与开源协议

欢迎参阅 [CONTRIBUTING.md](CONTRIBUTING.md) 提交改进。

本项目采用 **MIT License** 开源，详见 [LICENSE](LICENSE)。

---

由 **大锤 · 新大锤创新（XinHammer）** 设计与开源 · [xinhammer.cn](https://xinhammer.cn) · [GitHub](https://github.com/XinHammer/personal-life-os)
