import { useAppDispatch } from "@/redux/hooks";
import { useFetchBoardsQuery } from "@/redux/services/apiSlice";
import { setCurrentBoardName } from "@/redux/features/appSlice";
import { openAddAndEditBoardModal } from "@/redux/features/appSlice";
import { useSession } from '@/lib/session';
import { quarterLabel } from "@/domain/rules";
import { useAppSelector } from "@/redux/hooks";
import { getCurrentBoardName } from "@/redux/features/appSlice";

export default function Sidebar() {
  // State to keep track of the index of the active board during navigation
  const { data: session, status } = useSession();
  const currentBoardName = useAppSelector(getCurrentBoardName);

  const { data: boards } = useFetchBoardsQuery();
  const groups = (() => {
    const map = new Map<string, NonNullable<typeof boards>>();
    for (const board of boards || []) {
      const key = board.quarter || "ongoing";
      map.set(key, [...(map.get(key) || []), board]);
    }
    return [...map.entries()].sort((a, b) => (a[0] === "ongoing" ? 1 : b[0] === "ongoing" ? -1 : b[0].localeCompare(a[0])));
  })();
  
  // Debug logging
  if (process.env.NODE_ENV !== 'production') {
    console.log('🔍 Sidebar - boards:', boards);
    console.log('🔍 Sidebar - boards length:', boards?.length);
  }
  
  const dispatch = useAppDispatch();

  // Function to handle navigation through boards
  const handleNav = (name: string) => {
    dispatch(setCurrentBoardName(name));
  };

  return (
    <aside className="hidden h-full w-[18.75rem] flex-none py-6 pr-6 dark:bg-dark-grey md:block">
      {boards && (
        <>
          {/* Display the number of boards available in the data */}
          <p className="text-medium-grey pl-[2.12rem] text-[.95rem] font-semibold uppercase pb-3">
            {`All Boards (${boards?.length || 0})`}
          </p>
          {groups.map(([key, list]) => (
            <div key={key} className="mb-3">
              <p className="pl-[2.12rem] pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                {key === "ongoing" ? "Ongoing" : quarterLabel(key)}
              </p>
              {list.map((board) => {
                const isActive = board.name === currentBoardName;
                const isShared = (board.owners || []).length > 0 || (board.members || []).length > 0;
                return (
                  <div
                    key={board.id}
                    onClick={() => handleNav(board.name)}
                    className={`${
                      isActive ? "rounded-tr-full rounded-br-full bg-blue-500 text-white" : "text-black"
                    } cursor-pointer flex items-center justify-between gap-2 pl-[2.12rem] pr-4 py-3`}
                  >
                    <p className="text-lg capitalize">{board.name}</p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        isShared ? "bg-blue-50 text-blue-700" : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {isShared ? "Shared" : board.area === "work" ? "Work" : "Personal"}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </>
      )}
     {/* trigger the create new board modal */}
     <button
         onClick={() => dispatch(openAddAndEditBoardModal("Add New Board"))}
         className="flex items-center space-x-2 pl-[2.12rem] py-3"
       >
         <p className="text-base font-bold capitalize text-main-purple">
           + Create New Board
         </p>
       </button>
    </aside>
  );
}