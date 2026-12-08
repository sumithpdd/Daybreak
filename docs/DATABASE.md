# Database

Daybreak Hub stores its data in the shared Firebase project `sumithprojects`.
The browser never reads or writes these records. Only the server does, through
the Admin SDK in `src/server/db.ts`.

Invoice Creator uses the same Firebase project. Its data stays under
`users/{uid}/...`. Daybreak does not put its boards and tasks there. Daybreak
collections are top-level names that start with `daybreak_`. The Firestore
rules allow a signed-in owner to use `users/{uid}/**` and deny every other
client read and write. That deny is what keeps `daybreak_*` server-only. Keep
`firestore.rules` the same in both repos. Whichever repo deploys the rules last
wins.

## Why the collections are flat

An earlier layout nested everything under `apps/hub/<collection>`. That made
the console harder to scan and mixed Daybreak with a path that looked like
app config. Each kind of record is now its own collection:

```
daybreak_users
daybreak_boards
daybreak_tasks
daybreak_goals
...
```

`col("tasks")` in `src/server/db.ts` is the only place that turns the short
name `tasks` into `daybreak_tasks`. Services call `col("tasks")`. They do not
hardcode the full collection id.

Document ids did not change when the data was flattened. A task's `boardId`
is still the id of a document in `daybreak_boards`.

## Every document has an owner

`ownerUid` is the Firebase uid of the person the record belongs to. Personal
records (goals, tags, habits, time entries, and the rest) are listed with:

```ts
col("goals").where("ownerUid", "==", caller.uid)
```

A task's `ownerUid` is the **board owner's** uid, not whoever last edited it.
An editor can change the task. The owner field stays the board owner. That is
set in `createTask` from `board.ownerUid`.

Boards also store email, because sharing is by email:

| Field | Who |
|---|---|
| `ownerUid` | Owner's Firebase uid |
| `ownerId` | Owner's email. Only this person can delete the board |
| `owners` | Editor emails. They can change the board, its tasks, and its sharing |
| `members` | Viewer emails. They can read |
| `accessEmails` | `ownerId` + `owners` + `members`, lower case. This is the field queries use |

`accessEmails` is derived. Do not let a client send a custom list. `accessEmails()`
in `src/domain/rules.ts` builds it.

## How records point at each other

There are no foreign-key constraints. The link is a string id on the document.
Services check that the caller can see the other record before they trust the id.

```
daybreak_users  id = Firebase uid
      │
      ├── daybreak_boards.ownerUid
      │         └── daybreak_tasks.boardId     task.ownerUid copies the board owner
      │                   ├── goalId            → daybreak_goals
      │                   ├── okrId             → daybreak_okrs
      │                   ├── learningPathId    → daybreak_learning_paths
      │                   ├── relatedIds[]      → other tasks (kept on both sides)
      │                   └── tags[]            → daybreak_tags
      │
      ├── daybreak_goals.ownerUid
      ├── daybreak_habits.ownerUid
      │         └── daybreak_habit_logs.habitId
      ├── daybreak_okrs.ownerUid
      ├── daybreak_tags.ownerUid
      └── daybreak_time_entries.taskId         optional link to a task
```

A goal does not store a list of task ids. Tasks store `goalId`. Progress is
computed: finished linked tasks divided by all linked tasks. One linked task
means that task finishes the goal. Several means all of them must be done.
Ticks on a checklist do not finish the task or the goal. The checklist is
the only subtask list. Task kind changes how it is shown: event items can be
a session (day, start, end) or a learning, learning and trip tasks use the
same list as their plan. A tag's count is how many tasks include that tag id.

A learning path has `boardId`. Its steps are ordinary tasks with
`learningPathId` and `pathOrder`. A step can also set `stage` (a short name),
`goalId`, and `okrId`. Older steps without those fields still render. Deleting
a path clears the link and leaves the tasks. Progress counts steps and
resources together. The learning page shows the step count and the resource
count separately. A step due after the path target date is a continuation, not
part of the closeout.

Habit logs use a fixed id: `{uid}_{habitId}_{date}`. Daily logs use
`{uid}_{date}`. Writing the same day again replaces that document instead of
adding a second one.

Access tokens live in `daybreak_access_tokens`. The document stores the
sha256 of the `hubmcp_` token, plus `ownerUid`, scopes, and expiry. The raw
token is shown once at creation and is not stored.

## What each collection holds

| Collection | What it is | How it is found |
|---|---|---|
| `daybreak_users` | Profile, time zone, morning priorities, email digest settings (`digest`, `digestLastSentOn`) | Document id is the uid. The hourly job finds people with `digest.enabled` equal to true |
| `daybreak_boards` | Name, area, quarter, columns, sharing | `accessEmails` array-contains the caller's email |
| `daybreak_tasks` | The work item. Columns live on the board; the task stores `columnId` and `status` (the column name) | `boardId` in the boards the caller can see |
| `daybreak_goals` | Outcome or learning goal. `quarter` is `YYYY-Q1` or null (ongoing) | `ownerUid` |
| `daybreak_learning_paths` | A path. `sharedWith` emails can view | `ownerUid`, or `sharedWith` array-contains email |
| `daybreak_okrs` | Objectives and key results | `ownerUid` |
| `daybreak_tags` | Name, colour, optional icon | `ownerUid` |
| `daybreak_categories` | OKR categories | `ownerUid` |
| `daybreak_trips` | Trip records. Trip tasks are tasks with `kind: "trip"` | `ownerUid` |
| `daybreak_activities` | Timeular-style activity buttons | `ownerUid` |
| `daybreak_time_entries` | A block of time. `end` is null while the timer runs. `day` is the local date | `ownerUid` and `day` |
| `daybreak_focus_sessions` | A finished Pomodoro | `ownerUid` |
| `daybreak_habits` | Daily or weekly habit | `ownerUid` |
| `daybreak_habit_logs` | Count for one habit on one day | `ownerUid` |
| `daybreak_daily_logs` | Notes, mood, Gemini summary for a day | Document id `{uid}_{date}` |
| `daybreak_access_tokens` | Hashed API tokens | `uid` / `ownerUid` |

`source` on a task says where it was created: `app`, `chat`, `mcp`, `api`,
`early`, or `import`.

The board, list, and grid hide a task when its due date is more than 45 days
before today. The record stays. "Older tasks" on the board shows them again.
Tasks with no due date stay on the board. Home rows link to `/board?task=<id>`.

## Queries stay simple on purpose

Firestore queries in this app use only:

- equality (`==`)
- `in`, in chunks of 30 (`queryIn` in `src/server/db.ts`)
- `array-contains`

That avoids composite indexes. If you need "tasks for this user that are due
this week", do not add a compound query. Load the tasks for the visible boards
and filter in the service. `listTasks` does this for area, kind, text, and
due dates.

Do not query `daybreak_*` from React. Add a service function and an endpoint.

## Images

Images are not Firestore documents. The task stores a small list:

```ts
images: { id, name, contentType, size, path, ownerUid }[]
```

The bytes live in Cloud Storage at:

```
daybreak_tasks/{ownerUid}/{taskId}/{imageId}
```

`src/server/storage.ts` builds that path. `src/server/services/images.ts`
checks that the caller can edit the task, writes the file with the Admin SDK,
and appends the metadata. The browser receives a short-lived signed URL. It
does not get Storage credentials.

Limits: JPEG, PNG, WEBP, or GIF, 1.5 MB each, 8 images on a task. Deleting a
task deletes its files.

## What not to store

- Do not store the raw `hubmcp_` token. Store the hash.
- Do not store Firebase Admin keys, Gemini keys, or EARLY secrets in a document.
- Do not put Daybreak documents under `users/{uid}`. That tree belongs to
  Invoice Creator.
- Do not add a field by editing only the UI. Add it to the Zod schema first,
  or a patch can drop it or a client can send a shape the server does not
  understand.
