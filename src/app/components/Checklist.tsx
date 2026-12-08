'use client';

import React, { useState } from 'react';
import { FaCheck, FaTrash, FaPlus, FaEye, FaEyeSlash } from 'react-icons/fa';
import { IChecklistItem } from '@/redux/services/apiSlice';
import { id } from '../utils/id';

interface ChecklistProps {
  items: IChecklistItem[];
  onItemsChange: (items: IChecklistItem[]) => void;
  kind?: "task" | "learning" | "trip" | "event";
}

const TITLES = { task: "Checklist", learning: "Study items", trip: "Trip plan", event: "Event plan" };

const Checklist: React.FC<ChecklistProps> = ({ items, onItemsChange, kind = "task" }) => {
  const [newItemText, setNewItemText] = useState('');
  const [sessionDay, setSessionDay] = useState('');
  const [sessionStart, setSessionStart] = useState('');
  const [sessionEnd, setSessionEnd] = useState('');
  const [hideCompleted, setHideCompleted] = useState(false);

  const completedCount = items.filter(item => item.completed).length;
  const totalCount = items.length;
  const progressPercentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const visibleItems = hideCompleted ? items.filter(item => !item.completed) : items;

  const addItem = (role: "item" | "session" | "learning" = "item") => {
    if (!newItemText.trim()) return;
    const start = /^\d{2}:\d{2}$/.test(sessionStart) ? sessionStart : undefined;
    const end = /^\d{2}:\d{2}$/.test(sessionEnd) ? sessionEnd : undefined;
    const newItem: IChecklistItem = {
      id: id('checklist-'),
      text: newItemText.trim(),
      completed: false,
      role: kind === "event" ? role : "item",
      day: role === "session" && sessionDay ? sessionDay : undefined,
      start: role === "session" ? start : undefined,
      end: role === "session" ? end : undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    onItemsChange([...items, newItem]);
    setNewItemText('');
    setSessionStart('');
    setSessionEnd('');
  };

  const toggleItem = (itemId: string) => {
    onItemsChange(items.map(item =>
      item.id === itemId ? { ...item, completed: !item.completed, updatedAt: new Date().toISOString() } : item
    ));
  };

  const deleteItem = (itemId: string) => {
    onItemsChange(items.filter(item => item.id !== itemId));
  };

  const deleteAllItems = () => {
    if (window.confirm('Are you sure you want to delete all checklist items?')) onItemsChange([]);
  };

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center space-x-2">
          <FaCheck className="text-gray-600" />
          <h3 className="font-semibold text-gray-800">{TITLES[kind]}</h3>
        </div>
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2">
            <div className="w-28 bg-gray-200 rounded-full h-2 overflow-hidden">
              <div className="bg-blue-500 h-2 transition-all duration-300" style={{ width: `${progressPercentage}%` }} />
            </div>
            <span className="text-sm text-gray-700 font-medium">{progressPercentage}%</span>
          </div>
          <button type="button" onClick={() => setHideCompleted(!hideCompleted)} className="text-sm text-gray-600 hover:text-gray-800">
            {hideCompleted ? <FaEye size={14} /> : <FaEyeSlash size={14} />}
          </button>
          {items.length > 0 && (
            <button type="button" onClick={deleteAllItems} className="text-sm text-red-600 hover:text-red-800">Delete</button>
          )}
        </div>
      </div>

      <div className="space-y-2 mb-3">
        {visibleItems.map((item) => (
          <div key={item.id} className="flex items-center space-x-3 group">
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); toggleItem(item.id); }}
              className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                item.completed ? 'bg-blue-500 border-blue-500 text-white' : 'border-gray-300 hover:border-blue-400'
              }`}
            >
              {item.completed && <FaCheck size={10} />}
            </button>
            <span className={`flex-1 ${item.completed ? 'line-through text-gray-500' : 'text-gray-800'}`}>
              {(item.start || item.day) && (
                <span className="mr-2 text-xs font-medium text-violet-700">
                  {[item.day, item.start && item.end ? `${item.start} to ${item.end}` : item.start].filter(Boolean).join(" ")}
                </span>
              )}
              {kind === "event" && item.role === "learning" && <span className="mr-2 text-xs uppercase text-gray-400">Learning</span>}
              {item.text}
            </span>
            <button type="button" onClick={(e) => { e.preventDefault(); deleteItem(item.id); }} className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700">
              <FaTrash size={12} />
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => addItem(kind === "event" ? "session" : "item")} className="flex items-center space-x-2 text-blue-600 hover:text-blue-800">
          <FaPlus size={12} />
          <span className="text-sm">{kind === "event" ? "Add session" : "Add an item"}</span>
        </button>
        <input
          type="text"
          value={newItemText}
          onChange={(e) => setNewItemText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(kind === "event" ? "session" : "item"); } }}
          placeholder={kind === "event" ? "Session title" : kind === "learning" ? "Study item" : kind === "trip" ? "Trip item" : "Add checklist item..."}
          className="min-w-40 flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {kind === "event" && (
          <>
            <input type="date" value={sessionDay} onChange={(e) => setSessionDay(e.target.value)} className="rounded-md border border-gray-300 px-2 py-2 text-sm" />
            <input value={sessionStart} onChange={(e) => setSessionStart(e.target.value)} placeholder="09:00" className="w-16 rounded-md border border-gray-300 px-2 py-2 text-sm" />
            <input value={sessionEnd} onChange={(e) => setSessionEnd(e.target.value)} placeholder="10:00" className="w-16 rounded-md border border-gray-300 px-2 py-2 text-sm" />
            <button type="button" onClick={() => addItem("learning")} className="text-sm text-gray-600 hover:text-gray-800">Add as learning</button>
          </>
        )}
      </div>
    </div>
  );
};

export default Checklist;
