export const ACTIVITY_COLORS = ["#2d9cef", "#22c55e", "#f59e0b", "#ef4444", "#a855f7", "#14b8a6", "#ec4899", "#64748b"];

export const AREA_LABELS = { work: "Work", personal: "Personal" } as const;
export const KIND_LABELS = { task: "Task", learning: "Learning", trip: "Trip" } as const;
export const AREA_COLORS = { work: "#2d9cef", personal: "#22c55e" } as const;

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h === 0 ? `${m}m` : `${h}h ${String(m).padStart(2, "0")}m`;
}
