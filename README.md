<p align="center">
  <img src="public/logo.svg" alt="Daybreak Hub" width="280" />
</p>

# Daybreak Hub

A personal productivity hub: morning page, Kanban boards and OKRs (from
Daybreak), learning paths, habits, a focus timer, Timeular-style time tracking,
a daily log and a Gemini assistant. Everything goes through one API, so you can
also add and manage tasks from Claude, Cursor or ChatGPT.

Single user today, multi-user ready: boards are shared by email (owners edit,
members view).

## Features

| Route | What it does |
|---|---|
| `/` | Morning page: priorities, quote, launch buttons, today's tasks, timer, habits, Gemini quick add |
| `/review` | Why open tasks are stuck, duplicate titles, related tasks, and how habits are going |
| `/goals` | Measurable goals. Progress is how many linked tasks are done. Learning goals and outcome goals |
| `/board` | Kanban with drag and drop; tasks have an **area** (Work or Personal) and a **kind** (Task, Learning or Trip) |
| `/learning` | Learning paths: goal, ordered steps (learning tasks), resource links, progress |
| `/okrs`, `/calendar` | OKRs and tasks by due date |
| `/time` | Activity buttons like Timeular faces, start/stop, manual entries, week totals, EARLY sync |
| `/focus` | Pomodoro timer linked to a task; blocks count as tracked time |
| `/habits` | Daily and weekly habits, streaks |
| `/log` | Daily log: completed tasks, time, habits, notes, mood, Gemini summary |
| `/mcp` | Create tokens and set up Claude, Cursor and ChatGPT |
| ✨ | Chat panel on every page: Gemini with the same tools as MCP |

## Architecture in one paragraph

React UI → RTK Query → `/api/v1` (one endpoint registry, which also generates the
OpenAPI spec) → services (business logic and access checks) → Firestore through
the Admin SDK. The MCP server (`/api/mcp`) and the Gemini chat use one shared
tool catalog that calls the same services. Zod schemas in `src/domain` are the
single source of truth for types and validation. The browser never touches
Firestore.

Start with the [junior developer guide](docs/JUNIOR_GUIDE.md). The one-page
map is [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Collections and links are
[docs/DATABASE.md](docs/DATABASE.md). LLM setup is [docs/MCP.md](docs/MCP.md).

## Run it

```bash
npm install
cp .env.local.example .env.local   # fill in
npm run dev                        # http://localhost:3000
npm run test:api                   # end-to-end API, sharing, MCP tests (no credentials)
```

| Variable | Where |
|---|---|
| `NEXT_PUBLIC_FIREBASE_*` | sumithprojects → Project settings → Your apps (used for sign-in only) |
| `FIREBASE_ADMIN_*` | Project settings → Service accounts → Generate new private key (server only) |
| `HUB_ALLOWED_EMAILS` | Google accounts allowed to sign in and use the API |
| `HUB_GEMINI_API_KEY`, `HUB_GEMINI_MODEL` | https://aistudio.google.com/apikey (server only) |
| `EARLY_API_KEY`, `EARLY_API_SECRET` | EARLY (Timeular) → Settings → API (server only) |
| `HUB_PUBLIC_URL` | Optional, server only. OpenAPI spec and links inside the morning email. Leave empty to use the address of the request for the spec |
| `HUB_RESEND_API_KEY`, `HUB_EMAIL_FROM` | Morning email. Resend API key, and a from address on a domain you have verified there |
| `CRON_SECRET` | Shared secret for the daily digest job (07:00 UTC). Vercel sends it as `Authorization: Bearer` |

## Connect LLMs

See [docs/MCP.md](docs/MCP.md). On `/mcp`, create a `hubmcp_` token and follow the
steps for GitHub Copilot, Claude, or a ChatGPT Custom GPT Action. The page
uses the address you opened.

## Firestore rules

Shared with Invoice Creator: clients may only use `users/{uid}/**` (Invoice
Creator). Daybreak collections are top-level `daybreak_*` names and are server-only. Keep `firestore.rules`
identical in both repos.
