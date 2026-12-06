"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import BoardTasks from "../components/BoardTasks";
import TasksView from "../components/TasksView";
import AddAndEditBoardModal from "../components/AddAndEditBoardModal";
import AddAndEditTaskModal from "../components/AddAndEditTaskModal";
import DeleteBoardAndTaskModal from "../components/DeleteBoardAndTaskModal";
import TagManagementModal from "../components/TagManagementModal";
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
import { getCurrentBoardName, getTagManagementModalValue, openAddAndEditTaskModal, setCurrentBoardName } from "@/redux/features/appSlice";
import { useFetchBoardsQuery } from "@/redux/services/apiSlice";
import { isStaleForBoard } from "@/domain/rules";
import { todayKey } from "@/lib/hub/helpers";

type View = "board" | "list" | "grid";
const VIEWS: { id: View; label: string }[] = [
  { id: "board", label: "▦ Board" },
  { id: "list", label: "☰ List" },
  { id: "grid", label: "▤ Grid" },
];

function OpenLinkedTask() {
  const params = useSearchParams();
  const taskId = params.get("task");
  const { data: boards } = useFetchBoardsQuery();
  const dispatch = useAppDispatch();
  const opened = useRef<string | null>(null);

  useEffect(() => {
    if (!taskId || !boards || opened.current === taskId) return;
    for (const board of boards) {
      for (const column of board.columns || []) {
        const index = (column.tasks || []).findIndex((task) => task.id === taskId);
        if (index < 0) continue;
        const task = column.tasks[index];
        dispatch(setCurrentBoardName(board.name));
        dispatch(openAddAndEditTaskModal({ variant: "Edit Task", title: task.title, index, name: column.name }));
        opened.current = taskId;
        return;
      }
    }
  }, [taskId, boards, dispatch]);

  return null;
}

export default function BoardPage() {
  const isTagManagementModalOpen = useAppSelector(getTagManagementModalValue);
  const currentBoardName = useAppSelector(getCurrentBoardName);
  const { data: boards = [] } = useFetchBoardsQuery();
  const [view, setView] = useState<View>("board");
  const [showOlder, setShowOlder] = useState(false);
  const board = boards.find((item) => item.name === currentBoardName) || boards[0];
  const olderCount = (board?.columns || []).reduce(
    (count, column) => count + (column.tasks || []).filter((task) => isStaleForBoard(task, todayKey())).length,
    0
  );

  return (
    <div className="app-dark flex h-screen flex-col">
      <Navbar />
      <Suspense fallback={null}>
        <OpenLinkedTask />
      </Suspense>
      <div className="flex items-center gap-2 overflow-x-auto border-b border-gray-200 px-3 py-2 md:px-6">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            onClick={() => setView(v.id)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              view === v.id ? "bg-blue-500 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            {v.label}
          </button>
        ))}
        {olderCount > 0 && (
          <button
            type="button"
            onClick={() => setShowOlder((value) => !value)}
            className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-200"
          >
            {showOlder ? "Hide older tasks" : `Older tasks (${olderCount})`}
          </button>
        )}
      </div>
      <main className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />
        {view === "board" ? (
          <BoardTasks showOlder={showOlder} />
        ) : (
          <div className="flex-1 overflow-auto p-3 md:p-6">
            <TasksView mode={view} showOlder={showOlder} />
          </div>
        )}
        <AddAndEditBoardModal />
        <AddAndEditTaskModal />
        <DeleteBoardAndTaskModal />
        <TagManagementModal isOpen={isTagManagementModalOpen} />
      </main>
    </div>
  );
}
