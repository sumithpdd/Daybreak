// Stored entities and API view models. Input shapes come from schemas.ts;
// these add the fields the server owns (ids, ownership, timestamps).

import type { z } from "zod";
import type * as S from "./schemas";

export type { Area, Kind, Priority, Source } from "./schemas";

type Timestamps = { createdAt: string; updatedAt: string };
/** Personal records are owned by one Firebase uid. */
type Owned = { id: string; ownerUid: string } & Timestamps;

export type Role = "owner" | "editor" | "viewer";

export interface Column {
  id: string;
  name: string;
}

export interface Board extends Timestamps {
  id: string;
  name: string;
  description?: string;
  area: S.Area;
  /** YYYY-Q1, or null when the board is not tied to a quarter. */
  quarter?: string | null;
  columns: Column[];
  ownerUid: string;
  /** Owner's email (Daybreak called this ownerId). */
  ownerId: string;
  /** Editors, by email. */
  owners: string[];
  /** Viewers, by email. */
  members: string[];
  /** ownerId + owners + members, lower-case; used for queries. */
  accessEmails: string[];
}

export type ChecklistItem = z.infer<typeof S.ChecklistItem>;

/** A file stored at daybreak_tasks/{ownerUid}/{taskId}/{id} in Cloud Storage. */
export interface TaskImage {
  id: string;
  name: string;
  contentType: string;
  size: number;
  path: string;
  ownerUid: string;
}

export interface Task extends Timestamps {
  id: string;
  /** Board owner's uid. Editors can change the task; the owner stays the board owner. */
  ownerUid: string;
  boardId: string;
  columnId: string;
  status: string; // column name
  order: number;
  title: string;
  description: string;
  notes?: string;
  area: S.Area;
  kind: S.Kind;
  priority?: S.Priority;
  tags: string[];
  assignedTo: string[];
  dueDate?: string | null;
  startDate?: string | null;
  completedDate?: string | null;
  timeSpent: number;
  timeEstimate?: number;
  checklistItems: ChecklistItem[];
  okrId?: string | null;
  keyResultId?: string | null;
  progress?: number;
  learningPathId?: string | null;
  /** Goal this task counts toward. */
  goalId?: string | null;
  pathOrder?: number;
  /** Other tasks that belong with this one. */
  relatedIds?: string[];
  /** Why this task is not moving, in the owner's words. */
  stallNote?: string;
  resourceUrl?: string | null;
  /** Short stage name, used by learning steps. */
  stage?: string;
  location?: string;
  bookingRef?: string;
  type?: "task" | "trip"; // legacy Daybreak field, mirrors kind === "trip"
  source: S.Source;
  createdBy: string;
  updatedBy: string;
  images?: TaskImage[];
}

/** A board as the UI sees it: columns with their tasks, plus your role. */
export interface BoardView extends Omit<Board, "columns"> {
  columns: (Column & { tasks: Task[] })[];
  role: Role;
}

export type LearningPath = Owned &
  Omit<z.infer<typeof S.LearningPathInput>, "boardId"> & { boardId: string; sharedWith: string[] };

export interface LearningPathView extends LearningPath {
  steps: Task[];
  progress: { done: number; total: number; percent: number; stepsDone: number; stepsTotal: number; resourcesDone: number; resourcesTotal: number };
}

export type Okr = Owned & z.infer<typeof S.OkrInput> & { ownerId: string };

export type Goal = Owned & z.infer<typeof S.GoalInput>;

export interface GoalView extends Goal {
  progress: { done: number; total: number; percent: number };
  tasks: { id: string; title: string; status: string; done: boolean; boardId: string }[];
}
export type Tag = Owned & z.infer<typeof S.TagInput>;
export type Category = Owned & z.infer<typeof S.CategoryInput>;
export type Trip = Owned & z.infer<typeof S.TripInput> & { ownerId: string };

export type Activity = Owned & z.infer<typeof S.ActivityInput> & { earlyId?: string };

export type TimeEntrySource = "timer" | "manual" | "focus" | "early";

export interface TimeEntry extends Owned {
  activityId: string | null;
  taskId?: string | null;
  note?: string;
  tags?: string[];
  start: string;
  end: string | null; // null while running
  durationMin?: number;
  /** Local calendar day of `start` in the owner's time zone (YYYY-MM-DD). */
  day: string;
  source: TimeEntrySource;
  earlyId?: string;
}

export type FocusSession = Owned & z.infer<typeof S.FocusSessionInput>;
export type Habit = Owned & z.infer<typeof S.HabitInput>;

export interface HabitLog {
  id: string; // `${habitId}_${date}`
  ownerUid: string;
  habitId: string;
  date: string;
  count: number;
  updatedAt: string;
}

export interface DailyLog {
  id: string; // `${uid}_${date}`
  ownerUid: string;
  date: string;
  notes: string;
  mood?: number | null;
  wins?: string;
  summary?: string;
  summaryModel?: string;
  updatedAt: string;
}

export interface Profile extends Timestamps {
  id: string; // uid
  ownerUid: string;
  email: string;
  name: string;
  avatar?: string;
  displayName?: string;
  bio?: string;
  city?: string;
  country?: string;
  experienceLevel?: "Beginner" | "Intermediate" | "Advanced";
  skills?: string[];
  expertise?: string[];
  interests?: string[];
  linkedin?: string;
  github?: string;
  website?: string;
  timezone: string;
  priorities: { id: string; text: string; done: boolean }[];
  /** Morning email. digestLastSentOn is the local day it last went out. */
  digest?: {
    enabled: boolean;
    frequency: "daily" | "weekdays" | "weekly";
    hour: number;
    sections: { today: boolean; overdue: boolean; thisWeek: boolean; habits: boolean };
  };
  digestLastSentOn?: string | null;
  integrations?: { early?: { lastSyncAt?: string; lastImported?: number } };
}

export interface ReviewLink {
  id: string;
  title: string;
  why: string;
}

export interface ReviewTask {
  id: string;
  title: string;
  boardId: string;
  boardName?: string;
  area: S.Area;
  kind: S.Kind;
  status: string;
  dueDate?: string | null;
  priority?: S.Priority;
  reasons: string[];
  related: ReviewLink[];
}

export interface HabitAdvice {
  id: string;
  name: string;
  icon?: string;
  frequency: "daily" | "weekly";
  streak: number;
  hits: number;
  possible: number;
  advice: string;
}

export interface TaskReview {
  date: string;
  open: number;
  done: number;
  dueToday: ReviewTask[];
  stalled: ReviewTask[];
  duplicates: { key: string; tasks: { id: string; title: string; status: string; boardName?: string; done: boolean }[] }[];
  habits: HabitAdvice[];
}

export interface Overview {
  date: string;
  openTasks: { total: number; work: number; personal: number; learning: number };
  dueToday: Pick<Task, "id" | "title" | "boardId" | "area" | "kind" | "dueDate">[];
  overdue: Pick<Task, "id" | "title" | "boardId" | "area" | "kind" | "dueDate">[];
  runningTimer: (TimeEntry & { activityName?: string }) | null;
  trackedTodayMin: number;
  habitsToday: { id: string; name: string; done: boolean }[];
  learningPaths: { id: string; title: string; percent: number }[];
}
