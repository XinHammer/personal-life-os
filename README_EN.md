# Personal Life OS + AI Field Guide

[中文](README.md) · Repository: [XinHammer/personal-life-os](https://github.com/XinHammer/personal-life-os) · Website: [xinhammer.cn](https://xinhammer.cn)

A **zero-runtime-dependency**, self-hosted personal dashboard and warm-paper AI prompt library. It runs as a single Node.js process backed by the built-in `node:sqlite` module so your check-ins and saved prompts stay on your own machine, with strict read-only `GET` summary endpoints for external AI agents.

## Visual Gallery

### `/life` Desktop Overview (4-Card Daily Dashboard)

![Personal Life OS desktop dashboard](docs/screenshots/life-desktop.png)

### `/guide` Warm-Paper Prompt Library

![AI Field Guide prompt library](docs/screenshots/guide-desktop.png)

### Search Filtering & Markdown Spec Reader

![AI Field Guide search and Markdown spec reader](docs/screenshots/guide-reader.png)

### Mobile Portrait Layout & Local Sign-in Gate

| `/life` Mobile Portrait (Zero Horizontal Overflow) | `/login` Single-Owner Sign-in |
| :---: | :---: |
| ![Personal Life OS mobile layout](docs/screenshots/life-mobile.png) | ![Personal Life OS login page](docs/screenshots/login-desktop.png) |

## Features

| Area | Included |
| --- | --- |
| `/life` (and `/`) | Daily three-anchor habit check-ins with streak tracking, synthetic sleep & recovery snapshot, percentage-only finance guardrails, project queue, and editable quick links with undo |
| `/guide` | Warm-paper prompt library, `/` keyboard search shortcut, tier filters (`All`, `Core`, `On-demand`, `Specialized`), copy confirmation, persistent favorites, and built-in Markdown spec reader |
| Privacy & Auth | Single-owner HMAC-signed session (`HttpOnly; SameSite=Strict`; `Secure` in production), local SQLite (WAL mode), and read-only `GET` bearer agent endpoints |
| Zero Runtime Deps | Production runtime uses only Node.js >= 22.13 standard modules including `node:sqlite` |
| Content Indexing | Add Markdown files to `content/prompts/` or `content/specs/` and rebuild the index with `npm run sync:guide` |
| PWA Ready | Installable web manifest and vector icon (`public/assets/icon.svg`) |

> Body and finance cards intentionally display clearly labeled synthetic demo values with no account or payment identifiers. Adapt the summary endpoints if you want to connect your own private read-only data sources.

## Quick Start

### Run Locally (Node.js >= 22.13)

```sh
npm install
cp .env.example .env
# Set OWNER_PASSWORD and a SESSION_SECRET (>= 24 chars) in .env
npm run sync:guide
npm run build
npm start
```

On Windows PowerShell, use `Copy-Item .env.example .env`. Open `http://127.0.0.1:3000`. SQLite data is stored under `./data/life-os.sqlite` by default.

### Run with Docker Compose

Set `OWNER_PASSWORD` and `SESSION_SECRET` (and optionally `AGENT_READONLY_TOKEN`, `TIME_ZONE`) in an untracked `.env` file, then run:

```sh
docker compose up --build -d
```

The container listens on `0.0.0.0:3000`, persists SQLite storage to the `life-os-data` volume (`/data`), and runs as the non-root `node` user. Terminate TLS with a reverse proxy before exposing the service beyond localhost.

## Routes & API

### Pages

- `GET /`, `GET /life` — Personal Life dashboard (redirects `302` to `/login?next=...` when signed out)
- `GET /guide` — Warm-paper AI Field Guide (redirects `302` to `/login?next=...` when signed out)
- `GET /login`, `POST /login`, `POST /logout` — Owner session sign-in and sign-out

### Cookie-Authenticated Endpoints

- `GET /api/life` — Today's check-ins and current full-day streak (`{ day, checkins, streak }`)
- `POST /api/life/toggle` — Toggle `{ "habit": 0 }` (`0–2`) and return updated check-in state and streak
- `GET /api/guide?q=...&tier=all|core|on-demand|specialized` — Search indexed prompts and specs
- `POST /api/guide/favorite` — Toggle `{ "id": "prompt-id" }` favorite state

### Read-Only Agent Endpoints (`GET` Only)

Requires `Authorization: Bearer $AGENT_READONLY_TOKEN`:

- `GET /api/agent/life/summary` — Today's check-in summary and privacy notice
- `GET /api/agent/guide/summary` — Count of indexed prompts and specs

Missing or invalid tokens receive `401`. Non-`GET` calls to `/api/agent/*` with a valid bearer token receive `403`, and agent credentials never authorize write endpoints (`401` / `403`).

## Content Indexing

Add `.md` files under `content/prompts/` with simple front matter (`title`, `tier`, `scene`, `tags`) and a prompt body. Add Markdown specs under `content/specs/`. Run `npm run sync:guide` to rebuild `public/guide-index.json`.

## Development & Verification

```sh
npm run typecheck
npm test
npm run build
npm run verify:clean
```

## Architecture

```mermaid
flowchart LR
  B[Browser: /life + /guide] --> S[Node.js HTTP Server]
  S --> A[Owner HMAC Session Auth]
  S --> DB[(Built-in SQLite: checkins + favorites)]
  S --> C[Indexed Markdown: prompts + specs]
  G[AI Agent Client] -->|GET + Bearer Token| S
```

## Configuration

See [`.env.example`](.env.example). Optional environment variables include `HOST` (default `127.0.0.1`), `PORT` (default `3000`), `DATA_DIR` (default `./data`), `TIME_ZONE` (default `UTC`), and `AGENT_READONLY_TOKEN`.

## Contributing & License

See [CONTRIBUTING.md](CONTRIBUTING.md) before submitting changes.

Released under the **MIT License**. See [LICENSE](LICENSE).

---

Crafted and open-sourced by **DaChui · XinHammer** · [xinhammer.cn](https://xinhammer.cn) · [GitHub](https://github.com/XinHammer/personal-life-os)
