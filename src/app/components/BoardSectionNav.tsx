"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { MdCalendarMonth, MdChecklist, MdGridOn, MdViewWeek } from "react-icons/md";

const ITEMS = [
  { id: "list" as const, label: "Tasks", href: "/board?view=list", Icon: MdChecklist },
  { id: "board" as const, label: "Board", href: "/board", Icon: MdViewWeek },
  { id: "grid" as const, label: "Grid", href: "/board?view=grid", Icon: MdGridOn },
  { id: "timeline" as const, label: "Timeline", href: "/calendar", Icon: MdCalendarMonth },
];

export type BoardSection = (typeof ITEMS)[number]["id"];

/** Tasks, Board, Grid and Timeline. Same links on the board and the calendar. */
export default function BoardSectionNav({
  active,
  onSelect,
}: {
  active: BoardSection;
  onSelect?: (id: "list" | "board" | "grid") => void;
}) {
  const router = useRouter();
  return (
    <div className="flex items-center gap-1 overflow-x-auto">
      {ITEMS.map(({ id, label, href, Icon }) => {
        const on = active === id;
        const className = `flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium ${
          on ? "border-blue-500 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"
        }`;
        if (id === "timeline" || !onSelect) {
          return (
            <Link key={id} href={href} className={className}>
              <Icon className="text-base" />
              {label}
            </Link>
          );
        }
        return (
          <button
            key={id}
            type="button"
            className={className}
            onClick={() => {
              onSelect(id);
              router.replace(href);
            }}
          >
            <Icon className="text-base" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
