"use client";

/** Emoji choices for tags, goals and habits. */
export const ICON_CHOICES = ["🎯", "📚", "💼", "🏡", "✈️", "💪", "🔥", "✅", "🧠", "📝", "🎨", "🚀", "💡", "📅", "⭐", "🏷️", "💰", "📦", "🧾", "🌱", "🎓", "🛠️", "📈", "❤️"];

export default function IconPicker({ value, onChange }: { value?: string; onChange: (icon: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {ICON_CHOICES.map((icon) => (
        <button
          key={icon}
          type="button"
          title={icon}
          onClick={() => onChange(value === icon ? "" : icon)}
          className={`flex h-9 w-9 items-center justify-center rounded-lg text-lg ${value === icon ? "bg-blue-100 ring-2 ring-blue-400" : "hover:bg-gray-100"}`}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}
