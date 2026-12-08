// Domain model for Daybreak Hub: Zod schemas are the single source of truth.
// Types are inferred from them; the same schemas validate REST bodies, MCP
// tool inputs and chat tool inputs. No I/O and no React in this folder.

import { z } from "zod";

// ── Shared enums ──────────────────────────────────────────────────────────────

/** Life area a task belongs to. "Personal – Learning" = area personal + kind learning. */
export const AREAS = ["work", "personal"] as const;
export const Area = z.enum(AREAS);
export type Area = z.infer<typeof Area>;

/** What sort of task it is. Learning tasks can belong to a learning path. */
export const KINDS = ["task", "learning", "trip", "event"] as const;
export const Kind = z.enum(KINDS);
export type Kind = z.infer<typeof Kind>;

export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const Priority = z.enum(PRIORITIES);
export type Priority = z.infer<typeof Priority>;

/** Where a change came from (shown in the UI, useful when LLMs add tasks). */
export const SOURCES = ["app", "chat", "mcp", "api", "early", "import"] as const;
export const Source = z.enum(SOURCES);
export type Source = z.infer<typeof Source>;


/**
 * Patch schema: every field optional and WITHOUT defaults. (Zod 4 applies
 * .default() even inside .partial(), which would reset fields on update.)
 */
type UnwrapDefault<X> = X extends z.ZodDefault<infer I> ? UnwrapDefault<I> : X;
export function patchOf<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const [k, v] of Object.entries(schema.shape)) {
    let f = v as z.ZodTypeAny;
    while (f instanceof z.ZodDefault) f = f.unwrap() as z.ZodTypeAny;
    shape[k] = f.optional();
  }
  return z.object(shape) as unknown as z.ZodObject<{ [K in keyof T]: z.ZodOptional<UnwrapDefault<T[K]>> }>;
}

/** A calendar quarter, such as 2026-Q4. */
export const Quarter = z.string().regex(/^\d{4}-Q[1-4]$/, "Use YYYY-Q1");

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Use YYYY-MM-DD (or a full ISO timestamp)");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const email = z.string().trim().toLowerCase().pipe(z.email());
const id = z.string().min(1).max(200);

// ── Boards and tasks ──────────────────────────────────────────────────────────

export const ColumnInput = z.object({ id: id.optional(), name: z.string().trim().min(1).max(60) });

export const BoardInput = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(2000).optional(),
  area: Area.default("personal").describe("Default area for new tasks on this board"),
  quarter: Quarter.nullable().optional().describe("Quarter this board belongs to, such as 2026-Q4. Null means ongoing."),
  columns: z.array(ColumnInput).min(1).max(10).default([{ name: "To Do" }, { name: "In Progress" }, { name: "Done" }]),
  owners: z.array(email).max(50).default([]).describe("Emails that can edit the board and its tasks"),
  members: z.array(email).max(50).default([]).describe("Emails that can view the board"),
});
export const BoardPatch = patchOf(BoardInput);

const clock = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");

export const ChecklistItem = z.object({
  id: id,
  text: z.string().max(500),
  completed: z.boolean(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  /** item is a normal subtask. session and learning are used when the task kind is event. */
  role: z.enum(["item", "session", "learning"]).optional(),
  day: day.optional(),
  start: clock.optional(),
  end: clock.optional(),
  url: z.url().optional(),
});

/** Fields a caller may set on a task. Names match Daybreak's original model. */
export const TaskFields = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().max(50_000).optional().describe("HTML or plain text"),
  notes: z.string().max(5000).optional(),
  area: Area.optional().describe("work or personal; defaults to the board's area"),
  kind: Kind.optional().describe("task, learning, trip or event; defaults to task"),
  priority: Priority.optional(),
  tags: z.array(id).max(30).optional().describe("Tag ids"),
  assignedTo: z.array(z.string()).max(20).optional().describe("Emails"),
  dueDate: isoDate.optional().nullable(),
  startDate: isoDate.optional().nullable(),
  timeEstimate: z.number().min(0).max(100_000).optional().describe("Minutes"),
  timeSpent: z.number().min(0).max(1_000_000).optional().describe("Minutes"),
  checklistItems: z.array(ChecklistItem).max(100).optional().describe("Subtasks. For an event, role session is a talk and role learning is a takeaway. For learning or trip, the same list is the plan."),
  okrId: id.optional().nullable(),
  keyResultId: id.optional().nullable(),
  progress: z.number().min(0).max(100).optional(),
  learningPathId: id.optional().nullable(),
  pathOrder: z.number().int().min(0).optional(),
  goalId: id.optional().nullable().describe("Goal this task counts toward"),
  relatedIds: z.array(id).max(30).optional().describe("Other task ids that belong with this one"),
  stallNote: z.string().max(500).optional().describe("Why this task is not moving"),
  resourceUrl: z.url().optional().nullable(),
  stage: z.string().trim().max(80).optional().describe("Short stage name on a learning step"),
  location: z.string().max(300).optional(),
  bookingRef: z.string().max(100).optional(),
});

export const TaskCreate = TaskFields.extend({
  boardId: id.optional().describe("Board to add to; defaults to your first board for the task's area"),
  columnId: id.optional().describe("Column id; defaults to the board's first column"),
  status: z.string().optional().describe("Column name, as an alternative to columnId"),
});

export const TaskPatch = patchOf(TaskFields).extend({
  columnId: id.optional().describe("Move to this column (same board)"),
  status: z.string().optional().describe("Move to the column with this name"),
});

export const TaskImageUpload = z.object({
  name: z.string().trim().min(1).max(200),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
  /** Base64, without a data: prefix. Decoded file must be 1.5 MB or smaller. */
  data: z.string().min(1).max(2_800_000),
});

export const TaskMove = z.object({
  columnId: id,
  position: z.number().int().min(0).default(0),
});

export const TaskQuery = z.object({
  boardId: id.optional(),
  area: Area.optional(),
  kind: Kind.optional(),
  state: z.enum(["open", "done", "all"]).default("open"),
  learningPathId: id.optional(),
  dueBefore: isoDate.optional().describe("Due on or before this date"),
  dueAfter: isoDate.optional(),
  q: z.string().max(200).optional().describe("Text search in title, notes and description"),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

// ── Learning paths ────────────────────────────────────────────────────────────

export const Resource = z.object({
  id: id,
  title: z.string().max(300),
  url: z.url().optional(),
  done: z.boolean().default(false),
});

export const LearningPathInput = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).optional(),
  area: Area.default("personal"),
  goal: z.string().max(1000).optional(),
  status: z.enum(["active", "paused", "done"]).default("active"),
  targetDate: day.optional().nullable(),
  boardId: id.optional().describe("Board for the path's steps; defaults to a Learning board"),
  resources: z.array(Resource).max(200).default([]),
});
export const LearningPathPatch = patchOf(LearningPathInput);

export const LearningStepInput = z.object({
  title: z.string().trim().min(1).max(300),
  notes: z.string().max(5000).optional(),
  resourceUrl: z.url().optional(),
  dueDate: isoDate.optional(),
  timeEstimate: z.number().min(0).optional(),
  stage: z.string().trim().max(80).optional(),
  goalId: id.optional().nullable(),
  okrId: id.optional().nullable(),
  keyResultId: id.optional().nullable(),
});

// ── OKRs, tags, categories, trips (owner-scoped, from Daybreak) ──────────────

export const KeyResult = z.object({
  id: id,
  text: z.string().max(500),
  completed: z.boolean().default(false),
  targetValue: z.string().max(100).optional(),
  currentValue: z.string().max(100).optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export const OkrInput = z.object({
  objective: z.string().trim().min(1).max(500),
  keyResults: z.array(KeyResult).max(10).default([]),
  status: z.enum(["Not Started", "In Progress", "Completed", "Needs Revision"]).default("Not Started"),
  category: z.array(z.string()).max(20).default([]),
  progress: z.number().min(0).max(100).default(0),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  notes: z.string().max(5000).optional(),
  archived: z.boolean().default(false),
  isOrganizational: z.boolean().default(false),
  area: Area.optional(),
});
export const OkrPatch = patchOf(OkrInput);

export const GOAL_KINDS = ["outcome", "learning"] as const;

export const GoalInput = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).optional(),
  kind: z.enum(GOAL_KINDS).default("outcome").describe("outcome is a result to finish; learning is a skill or study goal"),
  area: Area.default("personal"),
  quarter: Quarter.nullable().optional(),
  icon: z.string().max(8).optional(),
  targetDate: day.optional().nullable(),
  status: z.enum(["active", "paused", "done"]).default("active"),
});
export const GoalPatch = patchOf(GoalInput);

export const TagInput = z.object({
  name: z.string().trim().min(1).max(50),
  color: z.string().max(20),
  description: z.string().max(300).optional(),
  icon: z.string().max(8).optional().describe("One emoji"),
});
export const TagPatch = patchOf(TagInput);

export const CategoryInput = z.object({ name: z.string().trim().min(1).max(100), color: z.string().max(20), description: z.string().max(300).optional(), isDefault: z.boolean().default(false) });
export const CategoryPatch = patchOf(CategoryInput);

export const TripInput = z.object({
  title: z.string().trim().min(1).max(200),
  type: z.enum(["personal", "work"]).default("personal"),
  startDate: day,
  endDate: day,
  location: z.string().max(300).optional(),
  bookingRef: z.string().max(100).optional(),
  details: z.string().max(5000).optional(),
});
export const TripPatch = patchOf(TripInput);

// ── Time tracking, focus, habits, daily log ───────────────────────────────────

export const ActivityInput = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().max(20).default("#2d9cef"),
  icon: z.string().max(8).optional(),
  area: Area.optional(),
  archived: z.boolean().default(false),
  order: z.number().int().default(0),
});
export const ActivityPatch = patchOf(ActivityInput);

export const TimerStart = z.object({
  activityId: id.optional().nullable(),
  activityName: z.string().max(60).optional().describe("Alternative to activityId: matched by name, created if missing"),
  taskId: id.optional().nullable(),
  note: z.string().max(1000).optional(),
});

export const TimeEntryInput = z.object({
  activityId: id.optional().nullable(),
  taskId: id.optional().nullable(),
  note: z.string().max(1000).optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
  start: z.iso.datetime({ offset: true }),
  end: z.iso.datetime({ offset: true }),
});
export const TimeEntryPatch = patchOf(TimeEntryInput);

export const TimeRangeQuery = z.object({ from: day, to: day.describe("Inclusive") });

export const FocusSessionInput = z.object({
  taskId: id.optional().nullable(),
  activityId: id.optional().nullable(),
  plannedMin: z.number().int().min(1).max(240),
  actualMin: z.number().int().min(0).max(240),
  completed: z.boolean(),
  start: z.iso.datetime({ offset: true }),
  end: z.iso.datetime({ offset: true }),
});

export const HabitInput = z.object({
  name: z.string().trim().min(1).max(100),
  icon: z.string().max(8).optional(),
  color: z.string().max(20).default("#22c55e"),
  frequency: z.enum(["daily", "weekly"]).default("daily"),
  target: z.number().int().min(1).max(50).default(1),
  area: Area.optional(),
  archived: z.boolean().default(false),
  order: z.number().int().default(0),
});
export const HabitPatch = patchOf(HabitInput);

export const HabitCount = z.object({ date: day, count: z.number().int().min(0).max(100) });

export const DailyLogInput = z.object({
  notes: z.string().max(20_000).optional(),
  mood: z.number().int().min(1).max(5).optional().nullable(),
  wins: z.string().max(5000).optional(),
});

// ── Profile ──────────────────────────────────────────────────────────────────

export const Priority3 = z.object({ id: id, text: z.string().max(300), done: z.boolean() });

export const DigestSections = z.object({
  today: z.boolean(),
  overdue: z.boolean(),
  thisWeek: z.boolean(),
  habits: z.boolean(),
});

export const DigestSettings = z.object({
  enabled: z.boolean(),
  frequency: z.enum(["daily", "weekdays", "weekly"]),
  hour: z.number().int().min(0).max(23),
  sections: DigestSections,
});

export const ProfilePatch = z.object({
  name: z.string().max(100).optional(),
  displayName: z.string().max(100).optional(),
  bio: z.string().max(2000).optional(),
  city: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  experienceLevel: z.enum(["Beginner", "Intermediate", "Advanced"]).optional(),
  skills: z.array(z.string().max(60)).max(50).optional(),
  expertise: z.array(z.string().max(60)).max(50).optional(),
  interests: z.array(z.string().max(60)).max(50).optional(),
  linkedin: z.string().max(300).optional(),
  github: z.string().max(300).optional(),
  website: z.string().max(300).optional(),
  timezone: z.string().max(60).optional(),
  priorities: z.array(Priority3).max(10).optional(),
  digest: DigestSettings.optional(),
});

// ── AI ───────────────────────────────────────────────────────────────────────

export const SuggestInput = z.object({
  subject: z.enum(["task", "goal", "board", "tag"]).describe("What the text is for"),
  text: z.string().trim().min(1).max(2000).describe("A rough note, title, or description to improve"),
  field: z.enum(["title", "description", "all"]).default("all"),
});

export const QuickAddInput = z.object({
  text: z.string().trim().min(1).max(2000),
  create: z.boolean().default(false).describe("true: create the task; false: return a draft only"),
});

export const ChatInput = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) }))
    .min(1)
    .max(40),
});

export const TokenCreate = z.object({
  label: z.string().trim().max(80).default("mcp"),
  scopes: z.array(z.enum(["read", "write"])).min(1).default(["read", "write"]),
  ttlDays: z.number().int().min(1).max(365).default(90),
});
