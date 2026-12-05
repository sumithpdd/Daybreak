"use client";

import { isFirebaseConfigured } from "@/lib/firebase";
import { signIn, signOut, useSession } from "@/lib/session";

export default function AuthBar({ online }: { online: boolean }) {
  const { data, status } = useSession();
  const user = data?.user;

  return (
    <div className="flex items-center gap-3">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
          online
            ? "border-accent/40 text-accent-light"
            : "border-border text-text-muted"
        }`}
        title={online ? "Online" : "Offline mode"}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            online ? "bg-accent" : "bg-text-muted"
          }`}
        />
        {online ? "Online" : "Offline"}
      </span>

      {!isFirebaseConfigured ? (
        <span className="rounded-full border border-border px-3 py-1.5 text-xs text-text-muted">
          Local mode
        </span>
      ) : status === "loading" ? (
        <span className="text-xs text-text-muted">Checking...</span>
      ) : user ? (
        <button
          onClick={() => signOut()}
          className="flex items-center gap-2 rounded-full border border-border bg-surface/70 px-3 py-1.5 text-xs font-semibold transition hover:border-accent/60"
        >
          {user.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.image}
              alt=""
              className="h-5 w-5 rounded-full"
            />
          )}
          Sign out
        </button>
      ) : (
        <button
          onClick={() => signIn()}
          className="rounded-full bg-accent px-4 py-1.5 text-xs font-bold text-white transition hover:bg-accent-light"
        >
          Sign in
        </button>
      )}
    </div>
  );
}
