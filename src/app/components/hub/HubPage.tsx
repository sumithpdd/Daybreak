"use client";

import Navbar from "../Navbar";
import { useSession, signIn } from "@/lib/session";

/** Layout for the hub pages: Daybreak's navbar plus a scrolling content area. */
export default function HubPage({ title, actions, children }: { title: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const { data: session, status } = useSession();
  return (
    <div className="app-dark flex h-screen flex-col">
      <Navbar />
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-6xl">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-gray-800">{title}</h1>
            {actions}
          </div>
          {status === "loading" ? (
            <p className="text-gray-500">Loading…</p>
          ) : !session ? (
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <p className="mb-3 text-gray-700">Sign in to use this page.</p>
              <button onClick={() => signIn()} className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white hover:bg-blue-600">
                Sign in with Google
              </button>
            </div>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}

export function Card({ title, right, children, className = "" }: { title?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-gray-200 bg-white p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-4 flex items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold text-gray-800">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}
