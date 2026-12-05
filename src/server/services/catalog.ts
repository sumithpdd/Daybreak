// Owner-scoped collections built on ownedService.
import "server-only";
import * as S from "@/domain/schemas";
import type { Activity, Category, Goal, Habit, Okr, Tag, Trip } from "@/domain/types";
import { ownedService } from "./owned";

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const byOrder = (a: { order?: number; name: string }, b: { order?: number; name: string }) => (a.order ?? 0) - (b.order ?? 0) || byName(a, b);

export const okrs = ownedService<typeof S.OkrInput, typeof S.OkrPatch, Okr>("okrs", "okr", "OKR", {
  sort: (a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""),
  extra: (c) => ({ ownerId: c.email }),
});
export const tags = ownedService<typeof S.TagInput, typeof S.TagPatch, Tag>("tags", "tag", "Tag", { sort: byName });
export const goalRecords = ownedService<typeof S.GoalInput, typeof S.GoalPatch, Goal>("goals", "goal", "Goal", {
  sort: (a, b) => (a.quarter || "9999").localeCompare(b.quarter || "9999") || a.title.localeCompare(b.title),
});
export const categories = ownedService<typeof S.CategoryInput, typeof S.CategoryPatch, Category>("categories", "cat", "Category", {
  sort: (a, b) => (a.isDefault === b.isDefault ? byName(a, b) : a.isDefault ? -1 : 1),
});
export const trips = ownedService<typeof S.TripInput, typeof S.TripPatch, Trip>("trips", "trip", "Trip", {
  sort: (a, b) => a.startDate.localeCompare(b.startDate),
  extra: (c) => ({ ownerId: c.email }),
});
export const activities = ownedService<typeof S.ActivityInput, typeof S.ActivityPatch, Activity>("activities", "act", "Activity", { sort: byOrder });
export const habits = ownedService<typeof S.HabitInput, typeof S.HabitPatch, Habit>("habits", "habit", "Habit", { sort: byOrder });
