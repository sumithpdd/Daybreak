# Daybreak Hub: guide for Claude Code

Read `docs/JUNIOR_GUIDE.md` first, then `docs/ARCHITECTURE.md` and
`docs/DATABASE.md`. README has features, env vars and setup.

## Commands

```bash
npm run dev        # http://localhost:3000
npm run build      # production build (run before pushing)
npm run typecheck
npm run test:api   # REST + sharing + tokens + MCP, in-memory Firestore
```

## Rules (don't break these)

- **The browser never touches Firestore.** Client code uses the hooks in
  `src/redux/services/apiSlice.ts`, which call `/api/v1`. Never import
  `firebase/firestore`, `firebase-admin` or `@/server/*` from `src/app`
  (except `src/app/api`), `src/lib` or `src/redux`.
- **Business logic and access checks live in `src/server/services/`.** REST
  endpoints, MCP tools and chat tools are thin wrappers that call services.
- **Schemas first.** Add or change fields in `src/domain/schemas.ts`; types are
  inferred. For patch schemas use `patchOf()`, never `.partial()` (Zod 4 applies
  defaults inside `.partial()` and would reset fields).
- **New REST endpoint:** `src/server/api/endpoints.ts`. **New LLM tool:**
  `src/server/tools/catalog.ts` (shows up in MCP and chat).
- **Data path:** top-level `daybreak_<collection>` via `col()` in `src/server/db.ts`. Every document has `ownerUid`. Task images use the same prefix in Storage: `daybreak_tasks/{ownerUid}/{taskId}/{imageId}`.
  Queries use only equality, `in` (chunked by `queryIn`) and `array-contains`,
  so no composite indexes. Keep it that way or add `firestore.indexes.json`.
- **Sharing:** boards by email (owner, editors in `owners[]`, viewers in
  `members[]`); tasks inherit. Use the helpers in `src/domain/rules.ts`.
- **Firestore rules are shared** with Invoice Creator; keep `firestore.rules`
  identical in both repos.
- Add a test to `tests/api.test.ts` for new endpoints or rules.

## Secrets

`.env.local` and service-account JSON files are git-ignored. `firestore.rules`
contains the owner's email, so keep the repo private. Use `HUB_ALLOWED_EMAILS`
for everything else.

## Style

Plain writing in UI and docs, no em dashes. Keep README and docs current when
features change. Push only when asked.
