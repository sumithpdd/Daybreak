# Architecture

Daybreak Hub is a Next.js app with a strict split: the React UI only talks to
the hub API, and only the server touches Firestore. The same server code backs
the web app, the REST API, the MCP server (Claude, Cursor, ChatGPT) and the
in-app Gemini chat.

```
Browser (React)                     LLM apps                   Scripts / ChatGPT Actions
  RTK Query hooks                   Claude, Cursor, ChatGPT    curl, Custom GPT
  src/redux/services/apiSlice.ts         │                          │
        │  Bearer <Firebase ID token>    │ Bearer hubmcp_…          │ Bearer hubmcp_…
        ▼                                ▼                          ▼
  /api/v1/[...path]  ◄── endpoint registry ──►  /api/v1/openapi.json
  /api/v1/chat (Gemini + tools)          /api/mcp (MCP server)
        │                                │
        └──────────┬─────────────────────┘
                   ▼
   src/server/auth.ts        resolveCaller → { uid, email, scopes, source }
   src/server/tools/         one tool catalog for MCP and chat
   src/server/services/      business logic + access checks
   src/server/db.ts          Firestore (Admin SDK), apps/hub/<collection>
                   │
   src/domain/               Zod schemas, types, pure rules (no I/O)
```

## Layers

| Layer | Folder | Rule |
|---|---|---|
| Domain | `src/domain/` | Zod schemas (single source of truth for types and validation), entity types, pure rules: permissions, kanban moves, dates, streaks, learning progress. No I/O, no React. |
| Data access | `src/server/db.ts`, `src/server/firebase-admin.ts` | The only code that talks to Firestore. All hub data is under `apps/hub/<collection>`. |
| Services | `src/server/services/` | Business logic. Every function takes a `Caller` and checks access itself. REST, MCP and chat call these and nothing else. |
| Auth | `src/server/auth.ts` | Resolves a Bearer credential to a `Caller`; mints, lists and revokes `hubmcp_` tokens. |
| REST | `src/server/api/endpoints.ts`, `registry.ts`, `src/app/api/v1/[...path]/route.ts` | Each endpoint is declared once: method, path, scope, Zod schemas, handler. The router and the OpenAPI spec are generated from that list. |
| Tools | `src/server/tools/catalog.ts` | One catalog of LLM tools (name, description, scope, Zod input, run). The MCP server and the Gemini chat both use it. |
| MCP | `packages/hub-mcp/`, `src/app/api/mcp/route.ts` | Stateless Streamable HTTP; one server per request. |
| AI | `src/server/ai/`, `src/server/services/ai.ts` | Gemini through the Vercel AI SDK with model fallback: chat, quick add, day summaries. |
| Client | `src/redux/services/apiSlice.ts`, `src/app/` | RTK Query over `/api/v1`. Components never import server code or Firestore. Firebase in the browser is for sign-in only. |

## Access model

- **Who can sign in:** `HUB_ALLOWED_EMAILS` (verified Google accounts). Add people there before sharing boards with them.
- **Boards** are shared by email: `ownerId` is the owner (full control, only one who can delete), `owners[]` are editors (edit the board, its tasks and its sharing), `members[]` are viewers (read only). `accessEmails` is derived for queries.
- **Tasks** inherit access from their board.
- **Learning paths** belong to their owner (`sharedWith[]` emails can view). Their steps are ordinary tasks on the path's board.
- **Personal data** (OKRs, tags, categories, trips, activities, time entries, focus sessions, habits, habit logs, daily logs) is owned by one `ownerUid`.
- **Scopes:** browser sessions have read and write. `hubmcp_` tokens are read-only or read and write. Tokens can't mint tokens.

## Data model

All under `apps/hub/` in the `sumithprojects` project:

| Collection | Key fields |
|---|---|
| `users/{uid}` | profile, `timezone`, `priorities`, `integrations` |
| `boards` | `name`, `area`, `quarter` (YYYY-Q1), `columns[{id,name}]`, `ownerUid`, `ownerId`, `owners[]`, `members[]`, `accessEmails[]` |
| `tasks` | `boardId`, `columnId`, `status`, `order`, `title`, `description`, `area` (work, personal), `kind` (task, learning, trip), `priority`, `tags`, `dueDate`, `completedDate`, `timeSpent`, `checklistItems`, `okrId`, `goalId`, `learningPathId`, `pathOrder`, `relatedIds`, `stallNote`, `source` (app, chat, mcp, api, import) |
| `goals` | `title`, `kind` (outcome, learning), `quarter`, `icon`, `status`, progress from linked tasks |
| `learningPaths` | `title`, `goal`, `area`, `status`, `targetDate`, `boardId`, `resources[]`, `ownerUid`, `sharedWith[]` |
| `okrs`, `tags`, `categories`, `trips` | as in Daybreak, plus `ownerUid` |
| `activities` | Timeular-style activity: `name`, `color`, `earlyId` |
| `timeEntries` | `start`, `end` (null while running), `durationMin`, `day` (local date, for queries), `activityId`, `taskId`, `source` (timer, manual, focus, early) |
| `focusSessions`, `habits`, `habitLogs`, `dailyLogs` | personal, keyed by owner |
| `accessTokens` | sha256 of `hubmcp_` tokens, scopes, expiry |

Queries use only equality, `in` and `array-contains`, so no composite indexes are needed.

**Firestore rules** are shared with Invoice Creator. They allow clients only `users/{uid}/**` (Invoice Creator's data) and deny everything else, so `apps/hub/**` is reachable only through the API. Keep `firestore.rules` identical in both repos.

## Adding things

- **A field on tasks:** `src/domain/schemas.ts` (TaskFields) → `src/domain/types.ts` → the UI form. REST, MCP and chat pick it up from the schema.
- **An endpoint:** add an `ep({...})` to `src/server/api/endpoints.ts` that calls a service. Set `gpt: true` to include it in the ChatGPT spec (keep that under 30 operations).
- **An LLM tool:** add a `t({...})` to `src/server/tools/catalog.ts`. It appears in MCP and in the chat.
- **Patch schemas:** use `patchOf(schema)`, never `.partial()`. Zod 4 applies `.default()` inside `.partial()`, which would reset fields on update. A test guards this.

## Tests

`npm run test:api` runs the REST API, sharing rules, tokens, MCP server and OpenAPI spec end to end against an in-memory Firestore (`tests/fakeFirebaseAdmin.ts`), no credentials needed.
