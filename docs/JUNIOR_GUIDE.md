# Junior developer guide

Read this before you change the app. The short map is
[ARCHITECTURE.md](ARCHITECTURE.md). The collections and links are
[DATABASE.md](DATABASE.md). Connecting Copilot, Claude, and ChatGPT is
[MCP.md](MCP.md).

## What this app is

Daybreak Hub is a personal productivity app: boards, tasks, goals, habits,
time tracking, and a Gemini assistant. The same server code answers three
clients:

- the React app in the browser
- the MCP server at `/api/mcp` (Copilot, Claude, Cursor)
- the REST API, including the smaller spec ChatGPT Actions import

Those clients must not each grow their own copy of "create a task". They call
services. The services check who is calling.

## Run it

```bash
npm install
cp .env.local.example .env.local   # fill in, never commit .env.local
npm run dev                        # http://localhost:3000
npm run test:api                   # API, sharing, tokens, MCP. No Firebase credentials.
npm run typecheck
```

`.env.local` holds the Firebase web config (sign-in only), the Firebase Admin
key (server only), `HUB_ALLOWED_EMAILS`, and the Gemini key. If your email is
not in `HUB_ALLOWED_EMAILS`, sign-in succeeds at Google and the API still
returns 403.

`npm run test:api` uses an in-memory Firestore (`tests/fakeFirebaseAdmin.ts`).
You can change a service and prove sharing rules without touching the real
database.

## The rule that matters most

The browser never touches Firestore or Cloud Storage.

| Allowed in `src/app`, `src/lib`, `src/redux` | Not allowed there |
|---|---|
| RTK Query hooks from `src/redux/services/apiSlice.ts` | `firebase/firestore` |
| `firebase/auth` for Google sign-in | `firebase-admin` |
| Types and pure functions from `src/domain` | `@/server/*` |

`src/app/api` is the exception. Those route files are server code. They stay
thin: read the request, call a service, return JSON.

## Follow one request

This is what happens when the board page creates a task.

1. The modal calls `useAddTaskMutation()` from `apiSlice.ts`.
2. The hook `fetch`es `POST /api/v1/tasks` with `Authorization: Bearer <Firebase ID token>`.
3. `src/app/api/v1/[...path]/route.ts` matches the path against the list in `src/server/api/endpoints.ts`.
4. `resolveCaller()` in `src/server/auth.ts` checks the token and `HUB_ALLOWED_EMAILS`. You get a `Caller`: `{ uid, email, scopes, source }`.
5. The endpoint calls `boards.createTask(caller, body)`. Zod has already parsed the body with `TaskCreate`.
6. The service checks the caller can edit the board, picks the column, sets `ownerUid` from the board, and writes `daybreak_tasks`.
7. The response is `{ ok: true, data: task }`. The hook invalidates the `Boards` cache, so the open page refetches.

The same `createTask` function runs if Claude calls the MCP tool `create_task`, or if the Gemini chat calls that tool. The tool catalog in `src/server/tools/catalog.ts` does not write to the database itself.

```
UI or LLM
   → endpoint or tool          thin, one service call
      → service                rules, access, writes
         → col()               Firestore
```

If you are about to write Firestore inside a React component, stop and add a
service instead.

## Where the files live

```
src/domain/                 schemas, types, pure rules. No database, no React.
src/server/db.ts            col(), getDoc, queryIn, clean
src/server/auth.ts          Caller, tokens
src/server/services/        the behaviour
src/server/api/endpoints.ts the REST list
src/server/tools/catalog.ts the LLM tool list
src/server/storage.ts       task image paths
src/app/api/                Next routes. Keep them thin.
src/app/                    pages and components
src/redux/services/apiSlice.ts   the only client API
src/lib/session.tsx         Google sign-in for the UI
packages/hub-mcp/           turns the tool catalog into an MCP server
tests/api.test.ts           end-to-end API tests
```

Two page styles exist, on purpose:

- Newer hub pages (`/goals`, `/review`, `/habits`, `/mcp`) use `HubPage` from `src/app/components/hub/HubPage.tsx`. They are a title, a card, and hooks.
- The kanban (`/board`, `/okrs`) is the older Daybreak screen: `Navbar`, `Sidebar`, `BoardTasks`, and modals. Which modal is open lives in `src/redux/features/appSlice.ts`.

Use `HubPage` for a new screen unless you are changing the board itself.

## Domain

`src/domain/schemas.ts` is the source of truth for a field. Zod checks REST
bodies, MCP inputs, and chat inputs. `src/domain/types.ts` describes the
stored document (ids, `ownerUid`, timestamps) which the client does not send.

`src/domain/rules.ts` is pure. `boardRole`, `planMove`, `quarterKey`, and
`goalProgress` do not read the database. Services call them, and a page may
call them to label a quarter. If a function needs Firestore, it belongs in a
service, not in `rules.ts`.

### patchOf, not .partial()

This is the bug that looks harmless and wipes data.

Zod 4 still applies `.default()` inside `.partial()`. A patch built that way
can reset `area` to `"personal"` or `columns` to To Do / In Progress / Done
when the client only wanted to rename the board.

Updates use `patchOf(schema)`. It makes every field optional and strips
defaults. `BoardPatch` and `TaskPatch` are built that way. A test in
`tests/api.test.ts` renames a board and checks the columns survive.

When you add a field with a default, add it to the input schema and make the
patch with `patchOf`. Do not call `.partial()`.

## Services

A service function takes a `Caller` first and checks access itself. It does
not trust the route to have done that, because MCP and chat call it too.

Personal records (tags, goals, habits, OKRs, activities) go through
`ownedService` in `src/server/services/owned.ts`. You give it the collection,
an id prefix, and a label. It lists by `ownerUid`, and create / update /
delete refuse another user's id. `src/server/services/catalog.ts` wires the
real collections.

Boards and tasks do not use `ownedService`. A board is shared, so access is
`boardRole(board, caller.email)`:

- owner: everything, and only the owner deletes the board
- editor: change the board and its tasks
- viewer: read
- anyone else: the service says the board was not found

Tasks do not have their own membership list. `taskFor` loads the task, then
loads the board, then uses the board role.

`clean()` removes `undefined` before a write. Firestore rejects `undefined`.
`null` is kept and means "clear this field".

`newId("task")` builds ids like `task_<time><random>`. Do not use the id the
browser invented for a new modal. `addTask` in `apiSlice.ts` strips that id
and the server assigns one.

Errors are `HubError` from `src/server/errors.ts`: `notFound`, `forbidden`,
`badRequest`. The route turns those into HTTP status codes. An unexpected
exception becomes 500 with the public message "Something went wrong". The
real error is logged on the server.

## REST

Add an endpoint in `src/server/api/endpoints.ts` with `ep({...})`:

```ts
ep({
  id: "completeTask",
  method: "POST",
  path: "/tasks/{id}/complete",
  scope: "write",
  tag: "Tasks",
  summary: "Mark a task done",
  handler: ({ caller, params }) => boards.completeTask(caller, params.id),
})
```

`id` becomes the OpenAPI `operationId`. `scope` is `read` or `write`.
`handler` calls one service. The router in `src/app/api/v1/[...path]/route.ts`
does auth, body size, rate limit, and Zod parse. You do not add a new
`route.ts` per feature.

`gpt: true` puts the operation in `/api/v1/openapi.json?profile=gpt`. That
spec must stay between 10 and 30 operations. Leave `gpt` off for admin or
rare calls.

Then add a hook in `apiSlice.ts`. Match the existing style: `fetchX` queries
and `saveX` mutations, `invalidatesTags` so other pages refetch. Export the
generated hook at the bottom of the file.

## LLM tools

`src/server/tools/catalog.ts` defines each tool once. `/api/mcp` registers
them. `/api/v1/chat` uses the same list with Gemini.

A tool has a name, a description the model reads, a scope, a Zod `input`, and
`run(caller, input)`. `run` calls a service. Descriptions should say when to
use the tool and what it must not invent. They should not include secrets or
a person's real tasks.

Read-only tokens fail `requireScope(caller, "write")` inside the service or
the tool. Tokens cannot mint tokens. Minting checks `caller.via === "session"`.

## The screen

Pages are client components. They render loading, empty, and error states
from the hook (`isLoading`, `isError`, `data`). They do not import
`getFirestore`.

`HubPage` already handles "not signed in". Inside it, call the hooks:

```tsx
const { data: goals = [], isLoading } = useFetchGoalsQuery();
const [saveGoal] = useSaveGoalMutation();
```

`data: goals = []` means the first render, before the request returns, is an
empty list rather than undefined.

Sign-in is `src/lib/session.tsx` (`useSession`, `signIn`, `signOut`). There
used to be a second hook. Do not add another. The morning bar and the hub
pages share this one.

Kanban drag and drop updates the RTK cache optimistically in `moveTask`, then
undoes it if the request fails. Copy that pattern if a drag must feel
instant. Do not also write the new order into `appSlice`. The server is the
source of truth after the request.

## Images

The edit-task modal mounts `TaskImages` only after the task exists, because
the file path includes the server id.

`POST /api/v1/tasks/{id}/images` sends the file as base64. The service checks
the board role, writes Storage at
`daybreak_tasks/{ownerUid}/{taskId}/{imageId}`, and stores the metadata on
the task. `GET` returns a signed URL that lasts 15 minutes. See
[DATABASE.md](DATABASE.md).

## How to add a field on tasks

1. Add it to `TaskFields` in `src/domain/schemas.ts`. `TaskPatch` is
   `patchOf(TaskFields)`, so the update schema follows.
2. Add it to the `Task` interface in `src/domain/types.ts` if it is stored.
3. Set it in `createTask` / `updateTask` if the server owns the value
   (`ownerUid` is server-owned and is not on `TaskFields`).
4. Show it in the modal or page.
5. In `apiSlice.ts`, strip it from the PATCH body if the client must not
   send it. `ownerUid` and `images` are stripped that way.
6. Add an assertion in `tests/api.test.ts`.

You do not add a Firestore index for one new field unless you query it with
another field. Prefer filtering in the service.

## How to add a personal collection

Use this when every row belongs to one uid and is not shared. Goals are the
model.

1. Add the name to `HubCollection` and `COLLECTION_ID` in `src/server/db.ts`.
   The collection id must be `daybreak_<name>`.
2. Add a Zod input and `patchOf` patch in `schemas.ts`, and a stored type
   that includes `ownerUid`.
3. Add `ownedService(...)` in `catalog.ts`.
4. Spread `crud(...)` into `endpoints.ts`, or write the handlers if the
   response is more than the document (goals add progress).
5. Add hooks and a page.
6. Test that another user cannot read the row.

Sharing, like boards, does not fit `ownedService`. Write a service that
resolves a role, as `boards.ts` does.

## How to add an LLM action

1. Make sure the service exists and checks the caller.
2. Add a `t({...})` to `hubTools`.
3. If ChatGPT should see it, also add a `gpt: true` endpoint, and count the
   operations in the gpt spec. The test fails outside 10 to 30.

## Tests

`tests/api.test.ts` calls the route handlers in process. A token looks like
`fake:<uid>:<email>:<verified 1|0>`. `me@example.com` is allowed.
`stranger@example.com` is not. The test file sets `HUB_ALLOWED_EMAILS` before
it imports the app.

Cover:

- the happy path
- a viewer or stranger being refused
- a patch that must not reset other fields

Do not point tests at the real Firebase project.

## Things that will break the app

- Importing `@/server/*` or `firebase/firestore` into a component. The client
  bundle must not contain the Admin key.
- `.partial()` on a schema that has defaults.
- A second way to create tasks that skips `createTask`.
- Querying two fields at once in Firestore (`ownerUid` and `dueDate` in one
  query). Add an index only if you have no other choice, and commit it.
- Putting Daybreak data in `users/{uid}`. Invoice Creator owns that path.
- Returning `e.message` for an unknown 500. Use `HubError` for messages that
  are safe to show.
- Committing `.env.local`, a service-account JSON, or a `hubmcp_` token.
- Hardcoding the public site URL in code or docs. The connect page uses the
  address in the browser. The OpenAPI spec uses `HUB_PUBLIC_URL` when that
  server variable is set.

## A short map of behaviour

| Idea | Where it is decided |
|---|---|
| Who may sign in | `HUB_ALLOWED_EMAILS`, checked in `resolveCaller` |
| Who may see a board | `boardRole` and `accessEmails` |
| What "done" means | Last column, or a status that contains "done" (`isTaskDone`) |
| Goal progress | Linked tasks finished / linked tasks (`goalProgress`) |
| Quarter of a new board | `quarterKey` for today in the user's time zone, default `Europe/London` |
| Why a task looks stuck | `buildTaskReview` in `rules.ts`, shown on `/review` |
| Duplicate titles | Same review helper, exact title match |

## If you are stuck

Trace the feature from the button to the hook, then to `endpoints.ts` or
`catalog.ts`, then to the service. The service is where the answer usually
is. The page should be easy to read. The service is allowed to be careful.
