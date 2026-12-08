// Client data layer: RTK Query over the hub REST API (/api/v1). The browser
// never talks to Firestore; every call carries the Firebase ID token and the
// server enforces access. Hook names are kept from Daybreak so components
// didn't need rewriting.

import { createApi, type BaseQueryFn } from "@reduxjs/toolkit/query/react";
import type { User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import type {
  Activity,
  Board,
  BoardView,
  Category,
  ChecklistItem,
  DailyLog,
  GoalView,
  Habit,
  HabitLog,
  LearningPath,
  LearningPathView,
  Okr,
  Overview,
  Profile,
  Tag,
  Task,
  TaskImage,
  TaskReview,
  TimeEntry,
  Trip,
} from "@/domain/types";

// ── Types the components use (Daybreak names) ────────────────────────────────

export type IUser = Profile;
export type ITag = Tag;
export type IChecklistItem = ChecklistItem;
export type ITask = Task;
export type IColumn = BoardView["columns"][number];
export type IBoard = BoardView;
export type IOKR = Okr;
export type IKeyResult = Okr["keyResults"][number];
export type ICategory = Category;
export type ITrip = Trip;
export type IActivity = Activity;
export type ITimeEntry = TimeEntry;
export type IHabit = Habit;
export type IHabitLog = HabitLog;
export type IDailyLog = DailyLog;
export type { GoalView };
export type ILearningPath = LearningPathView;
export type { Overview };

export type DayFacts = {
  date: string;
  completedTasks: { id: string; title: string; area: string; kind: string; board: string }[];
  openTasksDueSoon: { id: string; title: string; due?: string; area: string }[];
  timeByActivity: { name: string; minutes: number }[];
  trackedMin: number;
  focusMin: number;
  habits: { name: string; done: boolean }[];
  notes: string;
  mood: number | null;
  summary?: string;
};

export type TokenMeta = { id: string; label: string; scopes: ("read" | "write")[]; createdAt: string; expiresAt: string; lastUsedAt?: string };
export type ChatReply = { reply: string; actions: { tool: string; input: unknown; ok: boolean; error?: string }[]; model: string };

// ── Base query ───────────────────────────────────────────────────────────────

type Args = { url: string; method?: string; body?: unknown; params?: Record<string, string | number | undefined> };

const hubBaseQuery: BaseQueryFn<Args, unknown, string> = async ({ url, method = "GET", body, params }) => {
  const user = auth.currentUser ?? (await new Promise<User | null>((resolve) => {
    const unsub = auth.onAuthStateChanged((u) => {
      unsub();
      resolve(u);
    });
  }));
  if (!user) return { error: "Not signed in" };
  const qs = params ? "?" + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString() : "";
  try {
    const res = await fetch(`/api/v1${url}${qs}`, {
      method,
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, "x-hub-client": "web", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: unknown; error?: string };
    if (!res.ok || !json.ok) return { error: json.error || `Request failed (${res.status})` };
    return { data: json.data };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Network error" };
  }
};

/** Strip nested tasks before sending columns to the server. */
const columnsOnly = (b: Partial<IBoard> & Record<string, unknown>) => {
  const { columns, id: _id, role: _r, createdAt: _c, updatedAt: _u, ownerUid: _o, ownerId: _oi, accessEmails: _a, ...rest } = b;
  return { ...rest, ...(columns ? { columns: columns.map((c) => ({ id: c.id, name: c.name })) } : {}) };
};

// ── API ──────────────────────────────────────────────────────────────────────

const ALL = [
  "Me", "Boards", "Tags", "OKRs", "Categories", "Trips", "Paths", "Activities", "TimeEntries", "Running",
  "Habits", "HabitLogs", "Days", "Overview", "Tokens", "Goals",
] as const;

export const fireStoreApi = createApi({
  reducerPath: "hubApi",
  baseQuery: hubBaseQuery,
  tagTypes: ALL,
  endpoints: (b) => ({
    // Me
    getCurrentUser: b.query<IUser, void>({ query: () => ({ url: "/me" }), providesTags: ["Me"] }),
    fetchUsers: b.query<IUser[], void>({ query: () => ({ url: "/me" }), transformResponse: (me: IUser) => [me], providesTags: ["Me"] }),
    updateUser: b.mutation<IUser, { userId?: string; userData: Partial<IUser> }>({
      query: ({ userData }) => {
        const { id: _i, email: _e, createdAt: _c, updatedAt: _u, avatar: _a, integrations: _x, ...rest } = userData as IUser;
        return { url: "/me", method: "PATCH", body: rest };
      },
      invalidatesTags: ["Me"],
    }),
    updatePriorities: b.mutation<IUser, IUser["priorities"]>({ query: (priorities) => ({ url: "/me", method: "PATCH", body: { priorities } }), invalidatesTags: ["Me"] }),
    fetchOverview: b.query<Overview, void>({ query: () => ({ url: "/overview" }), providesTags: ["Overview"] }),
    fetchReview: b.query<TaskReview, void>({ query: () => ({ url: "/review" }), providesTags: ["Boards", "Habits", "HabitLogs", "Overview"] }),
    fetchDigestStatus: b.query<{ emailConfigured: boolean; to: string; digest: IUser["digest"] | null; lastSentOn: string | null }, void>({
      query: () => ({ url: "/digest" }),
      providesTags: ["Me"],
    }),
    previewDigest: b.mutation<{ subject: string; happening: string; items: { taskId: string; title: string; dueDate?: string; why: string; finish: string }[]; closing: string; habits: string[]; date: string }, void>({
      query: () => ({ url: "/digest/preview", method: "POST" }),
    }),
    sendDigestNow: b.mutation<{ to: string; subject: string; happening: string; closing: string; habits: string[]; date: string; items: { taskId: string; title: string; dueDate?: string; why: string; finish: string }[] }, void>({
      query: () => ({ url: "/digest/send", method: "POST" }),
      invalidatesTags: ["Me"],
    }),
    suggestFields: b.mutation<{ title: string; description: string; icon: string | null; model: string }, { subject: "task" | "goal" | "board" | "tag"; text: string; field?: "title" | "description" | "all" }>({
      query: (body) => ({ url: "/ai/suggest", method: "POST", body }),
    }),

    // Tags
    fetchTags: b.query<ITag[], void>({ query: () => ({ url: "/tags" }), providesTags: ["Tags"] }),
    createTag: b.mutation<ITag, Partial<ITag>>({ query: (body) => ({ url: "/tags", method: "POST", body }), invalidatesTags: ["Tags"] }),
    updateTag: b.mutation<ITag, { tagId: string; tagData: Partial<ITag> }>({ query: ({ tagId, tagData }) => ({ url: `/tags/${tagId}`, method: "PATCH", body: tagData }), invalidatesTags: ["Tags"] }),
    deleteTag: b.mutation<unknown, string>({ query: (id) => ({ url: `/tags/${id}`, method: "DELETE" }), invalidatesTags: ["Tags"] }),

    // Boards
    fetchBoards: b.query<IBoard[], void>({ query: () => ({ url: "/boards" }), providesTags: ["Boards"] }),
    createBoard: b.mutation<IBoard, Partial<IBoard> & Record<string, unknown>>({ query: (body) => ({ url: "/boards", method: "POST", body: columnsOnly(body) }), invalidatesTags: ["Boards"] }),
    updateBoard: b.mutation<IBoard, { boardId: string; boardData: Partial<IBoard> & Record<string, unknown> }>({
      query: ({ boardId, boardData }) => ({ url: `/boards/${boardId}`, method: "PATCH", body: columnsOnly(boardData) }),
      invalidatesTags: ["Boards", "Overview"],
    }),
    deleteBoard: b.mutation<unknown, string>({ query: (id) => ({ url: `/boards/${id}`, method: "DELETE" }), invalidatesTags: ["Boards", "Overview"] }),

    // Tasks
    addTask: b.mutation<ITask, { boardId?: string; columnId?: string; taskData: Partial<ITask> }>({
      query: ({ boardId, columnId, taskData }) => {
        const { id: _i, order: _o, status, createdAt: _c, updatedAt: _u, createdBy: _cb, updatedBy: _ub, completedDate: _d, source: _s, type: _t, ...fields } = taskData;
        return { url: "/tasks", method: "POST", body: { ...fields, boardId, columnId, status: columnId ? undefined : status } };
      },
      invalidatesTags: ["Boards", "Overview", "Paths", "Goals"],
    }),
    updateTask: b.mutation<ITask, { boardId?: string; columnId?: string; taskId: string; taskData: Partial<ITask> }>({
      query: ({ taskId, taskData }) => {
        const { id: _i, order: _o, boardId: _b, createdAt: _c, updatedAt: _u, createdBy: _cb, updatedBy: _ub, completedDate: _d, source: _s, type: _t, ownerUid: _ou, images: _im, ...fields } = taskData;
        return { url: `/tasks/${taskId}`, method: "PATCH", body: fields };
      },
      invalidatesTags: ["Boards", "Overview", "Paths", "Goals"],
    }),
    moveTask: b.mutation<ITask, { boardId?: string; sourceColumnId?: string; destinationColumnId: string; taskId: string; newPosition: number; isLastColumn?: boolean }>({
      query: ({ taskId, destinationColumnId, newPosition }) => ({ url: `/tasks/${taskId}/move`, method: "POST", body: { columnId: destinationColumnId, position: newPosition } }),
      // Optimistic reorder so drag and drop feels instant.
      async onQueryStarted({ taskId, destinationColumnId, newPosition }, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          fireStoreApi.util.updateQueryData("fetchBoards", undefined, (boards) => {
            for (const board of boards) {
              const from = board.columns.find((c) => c.tasks.some((t) => t.id === taskId));
              const to = board.columns.find((c) => c.id === destinationColumnId);
              if (!from || !to) continue;
              const task = from.tasks.find((t) => t.id === taskId)!;
              from.tasks = from.tasks.filter((t) => t.id !== taskId);
              to.tasks.splice(newPosition, 0, { ...task, columnId: to.id, status: to.name });
            }
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      },
      invalidatesTags: ["Boards", "Overview", "Paths"],
    }),
    completeTask: b.mutation<ITask, string>({ query: (id) => ({ url: `/tasks/${id}/complete`, method: "POST" }), invalidatesTags: ["Boards", "Overview", "Paths", "Goals"] }),
    deleteTask: b.mutation<unknown, string>({ query: (id) => ({ url: `/tasks/${id}`, method: "DELETE" }), invalidatesTags: ["Boards", "Overview", "Paths", "Goals"] }),
    addTaskImage: b.mutation<{ image: TaskImage; url: string }, { taskId: string; name: string; contentType: string; data: string }>({
      query: ({ taskId, ...body }) => ({ url: `/tasks/${taskId}/images`, method: "POST", body }),
      invalidatesTags: ["Boards"],
    }),
    fetchTaskImageUrl: b.query<{ url: string }, { taskId: string; imageId: string }>({
      query: ({ taskId, imageId }) => ({ url: `/tasks/${taskId}/images/${imageId}` }),
    }),
    deleteTaskImage: b.mutation<unknown, { taskId: string; imageId: string }>({
      query: ({ taskId, imageId }) => ({ url: `/tasks/${taskId}/images/${imageId}`, method: "DELETE" }),
      invalidatesTags: ["Boards"],
    }),
    quickAdd: b.mutation<{ draft: Record<string, unknown>; task?: ITask }, { text: string; create: boolean }>({ query: (body) => ({ url: "/tasks/quick-add", method: "POST", body }), invalidatesTags: ["Boards", "Overview"] }),

    // Goals
    fetchGoals: b.query<GoalView[], void>({ query: () => ({ url: "/goals" }), providesTags: ["Goals"] }),
    saveGoal: b.mutation<GoalView, Partial<GoalView> & { title: string }>({
      query: ({ id, title, description, kind, area, quarter, icon, targetDate, status }) =>
        id
          ? { url: `/goals/${id}`, method: "PATCH", body: { title, description, kind, area, quarter, icon, targetDate, status } }
          : { url: "/goals", method: "POST", body: { title, description, kind, area, quarter, icon, targetDate, status } },
      invalidatesTags: ["Goals"],
    }),
    deleteGoal: b.mutation<unknown, string>({ query: (id) => ({ url: `/goals/${id}`, method: "DELETE" }), invalidatesTags: ["Goals", "Boards"] }),

    // Learning paths
    fetchLearningPaths: b.query<ILearningPath[], void>({ query: () => ({ url: "/learning-paths" }), providesTags: ["Paths"] }),
    createLearningPath: b.mutation<ILearningPath, Partial<LearningPath>>({ query: (body) => ({ url: "/learning-paths", method: "POST", body }), invalidatesTags: ["Paths", "Boards"] }),
    updateLearningPath: b.mutation<ILearningPath, { id: string; patch: Partial<LearningPath> }>({ query: ({ id, patch }) => ({ url: `/learning-paths/${id}`, method: "PATCH", body: patch }), invalidatesTags: ["Paths"] }),
    deleteLearningPath: b.mutation<unknown, string>({ query: (id) => ({ url: `/learning-paths/${id}`, method: "DELETE" }), invalidatesTags: ["Paths", "Boards"] }),
    addLearningStep: b.mutation<ITask, { pathId: string; title: string; resourceUrl?: string; dueDate?: string }>({
      query: ({ pathId, ...body }) => ({ url: `/learning-paths/${pathId}/steps`, method: "POST", body }),
      invalidatesTags: ["Paths", "Boards", "Overview"],
    }),

    // OKRs, categories, trips
    fetchOKRs: b.query<IOKR[], void>({ query: () => ({ url: "/okrs" }), providesTags: ["OKRs"] }),
    createOKR: b.mutation<IOKR, Partial<IOKR>>({ query: (body) => ({ url: "/okrs", method: "POST", body }), invalidatesTags: ["OKRs"] }),
    updateOKR: b.mutation<IOKR, { okrId: string; okrData: Partial<IOKR> }>({ query: ({ okrId, okrData }) => ({ url: `/okrs/${okrId}`, method: "PATCH", body: okrData }), invalidatesTags: ["OKRs"] }),
    deleteOKR: b.mutation<unknown, string>({ query: (id) => ({ url: `/okrs/${id}`, method: "DELETE" }), invalidatesTags: ["OKRs"] }),
    fetchCategories: b.query<ICategory[], void>({ query: () => ({ url: "/categories" }), providesTags: ["Categories"] }),
    createCategory: b.mutation<ICategory, Partial<ICategory>>({ query: (body) => ({ url: "/categories", method: "POST", body }), invalidatesTags: ["Categories"] }),
    updateCategory: b.mutation<ICategory, Partial<ICategory> & { id: string }>({ query: ({ id, ...body }) => ({ url: `/categories/${id}`, method: "PATCH", body }), invalidatesTags: ["Categories"] }),
    deleteCategory: b.mutation<unknown, string>({ query: (id) => ({ url: `/categories/${id}`, method: "DELETE" }), invalidatesTags: ["Categories"] }),
    fetchTrips: b.query<ITrip[], void>({ query: () => ({ url: "/trips" }), providesTags: ["Trips"] }),
    createTrip: b.mutation<ITrip, Partial<ITrip>>({ query: (body) => ({ url: "/trips", method: "POST", body }), invalidatesTags: ["Trips"] }),
    updateTrip: b.mutation<ITrip, { tripId: string; tripData: Partial<ITrip> }>({ query: ({ tripId, tripData }) => ({ url: `/trips/${tripId}`, method: "PATCH", body: tripData }), invalidatesTags: ["Trips"] }),
    deleteTrip: b.mutation<unknown, string>({ query: (id) => ({ url: `/trips/${id}`, method: "DELETE" }), invalidatesTags: ["Trips"] }),

    // Time
    fetchActivities: b.query<IActivity[], void>({ query: () => ({ url: "/activities" }), providesTags: ["Activities"] }),
    saveActivity: b.mutation<IActivity, Partial<IActivity> & { name: string }>({
      query: ({ id, ...body }) => (id ? { url: `/activities/${id}`, method: "PATCH", body } : { url: "/activities", method: "POST", body }),
      invalidatesTags: ["Activities"],
    }),
    fetchTimeEntries: b.query<ITimeEntry[], { from: string; to: string }>({ query: (params) => ({ url: "/time-entries", params }), providesTags: ["TimeEntries"] }),
    fetchRunningEntry: b.query<ITimeEntry | null, void>({ query: () => ({ url: "/timer" }), providesTags: ["Running"] }),
    startTimer: b.mutation<ITimeEntry, { activityId?: string | null; activityName?: string; taskId?: string | null; note?: string }>({
      query: (body) => ({ url: "/timer/start", method: "POST", body }),
      invalidatesTags: ["Running", "TimeEntries", "Overview", "Boards"],
    }),
    stopTimer: b.mutation<unknown, { note?: string } | void>({ query: (body) => ({ url: "/timer/stop", method: "POST", body: body || {} }), invalidatesTags: ["Running", "TimeEntries", "Overview", "Boards"] }),
    saveTimeEntry: b.mutation<ITimeEntry, Partial<ITimeEntry> & { start: string; end: string }>({
      query: ({ id, activityId, taskId, note, start, end }) => (id ? { url: `/time-entries/${id}`, method: "PATCH", body: { activityId, taskId, note, start, end } } : { url: "/time-entries", method: "POST", body: { activityId, taskId, note, start, end } }),
      invalidatesTags: ["TimeEntries", "Overview", "Boards"],
    }),
    deleteTimeEntry: b.mutation<unknown, string>({ query: (id) => ({ url: `/time-entries/${id}`, method: "DELETE" }), invalidatesTags: ["TimeEntries", "Overview"] }),
    logFocusSession: b.mutation<unknown, { taskId?: string | null; activityId?: string | null; plannedMin: number; actualMin: number; completed: boolean; start: string; end: string }>({
      query: (body) => ({ url: "/focus-sessions", method: "POST", body }),
      invalidatesTags: ["TimeEntries", "Overview", "Boards"],
    }),
    earlySync: b.mutation<{ activities: number; timeEntries: number }, { from: string; to: string }>({ query: (body) => ({ url: "/integrations/early/sync", method: "POST", body }), invalidatesTags: ["Activities", "TimeEntries", "Me"] }),

    // Habits
    fetchHabits: b.query<IHabit[], void>({ query: () => ({ url: "/habits" }), providesTags: ["Habits"] }),
    saveHabit: b.mutation<IHabit, Partial<IHabit> & { name: string }>({
      query: ({ id, ...body }) => (id ? { url: `/habits/${id}`, method: "PATCH", body } : { url: "/habits", method: "POST", body }),
      invalidatesTags: ["Habits", "Overview"],
    }),
    deleteHabit: b.mutation<unknown, string>({ query: (id) => ({ url: `/habits/${id}`, method: "DELETE" }), invalidatesTags: ["Habits", "HabitLogs", "Overview"] }),
    fetchHabitLogs: b.query<IHabitLog[], { from: string; to: string }>({ query: (params) => ({ url: "/habit-logs", params }), providesTags: ["HabitLogs"] }),
    setHabitCount: b.mutation<unknown, { habitId: string; date: string; count: number }>({
      query: ({ habitId, date, count }) => ({ url: `/habits/${habitId}/log`, method: "PUT", body: { date, count } }),
      invalidatesTags: ["HabitLogs", "Overview", "Days"],
    }),

    // Days
    fetchDay: b.query<DayFacts, string>({ query: (date) => ({ url: `/days/${date}` }), providesTags: ["Days"] }),
    saveDailyLog: b.mutation<IDailyLog, { date: string; notes?: string; mood?: number | null }>({
      query: ({ date, ...body }) => ({ url: `/days/${date}/log`, method: "PUT", body }),
      invalidatesTags: ["Days"],
    }),
    summariseDay: b.mutation<{ summary: string; model: string }, string>({ query: (date) => ({ url: "/days/summary", method: "POST", body: { date } }), invalidatesTags: ["Days"] }),

    // Chat and tokens
    chat: b.mutation<ChatReply, { messages: { role: "user" | "assistant"; content: string }[] }>({ query: (body) => ({ url: "/chat", method: "POST", body }), invalidatesTags: [...ALL] }),
    fetchTokens: b.query<TokenMeta[], void>({ query: () => ({ url: "/tokens" }), providesTags: ["Tokens"] }),
    createToken: b.mutation<TokenMeta & { token: string }, { label: string; scopes: ("read" | "write")[]; ttlDays: number }>({ query: (body) => ({ url: "/tokens", method: "POST", body }), invalidatesTags: ["Tokens"] }),
    revokeToken: b.mutation<unknown, string>({ query: (id) => ({ url: `/tokens/${id}`, method: "DELETE" }), invalidatesTags: ["Tokens"] }),
  }),
});

export const {
  useGetCurrentUserQuery,
  useFetchUsersQuery,
  useUpdateUserMutation,
  useUpdatePrioritiesMutation,
  useFetchOverviewQuery,
  useFetchReviewQuery,
  useFetchDigestStatusQuery,
  usePreviewDigestMutation,
  useSendDigestNowMutation,
  useSuggestFieldsMutation,
  useFetchGoalsQuery,
  useSaveGoalMutation,
  useDeleteGoalMutation,
  useFetchTagsQuery,
  useCreateTagMutation,
  useUpdateTagMutation,
  useDeleteTagMutation,
  useFetchBoardsQuery,
  useCreateBoardMutation,
  useUpdateBoardMutation,
  useDeleteBoardMutation,
  useAddTaskMutation,
  useUpdateTaskMutation,
  useMoveTaskMutation,
  useCompleteTaskMutation,
  useDeleteTaskMutation,
  useAddTaskImageMutation,
  useFetchTaskImageUrlQuery,
  useDeleteTaskImageMutation,
  useQuickAddMutation,
  useFetchLearningPathsQuery,
  useCreateLearningPathMutation,
  useUpdateLearningPathMutation,
  useDeleteLearningPathMutation,
  useAddLearningStepMutation,
  useFetchOKRsQuery,
  useCreateOKRMutation,
  useUpdateOKRMutation,
  useDeleteOKRMutation,
  useFetchCategoriesQuery,
  useCreateCategoryMutation,
  useUpdateCategoryMutation,
  useDeleteCategoryMutation,
  useFetchTripsQuery,
  useCreateTripMutation,
  useUpdateTripMutation,
  useDeleteTripMutation,
  useFetchActivitiesQuery,
  useSaveActivityMutation,
  useFetchTimeEntriesQuery,
  useFetchRunningEntryQuery,
  useStartTimerMutation,
  useStopTimerMutation,
  useSaveTimeEntryMutation,
  useDeleteTimeEntryMutation,
  useLogFocusSessionMutation,
  useEarlySyncMutation,
  useFetchHabitsQuery,
  useSaveHabitMutation,
  useDeleteHabitMutation,
  useFetchHabitLogsQuery,
  useSetHabitCountMutation,
  useFetchDayQuery,
  useSaveDailyLogMutation,
  useSummariseDayMutation,
  useChatMutation,
  useFetchTokensQuery,
  useCreateTokenMutation,
  useRevokeTokenMutation,
} = fireStoreApi;
