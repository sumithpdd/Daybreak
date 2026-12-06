"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { signIn, useSession } from "@/lib/session";

export default function SignInPage() {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated") router.replace("/");
  }, [status, router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-200 p-6">
      <div className="text-center">
        <h1 className="mb-4 text-2xl font-bold text-gray-800">Sign in to Daybreak</h1>
        <p className="mb-6 text-gray-600">Use the Google account that is allowed on this hub.</p>
        <button
          type="button"
          onClick={() => signIn()}
          className="rounded-lg bg-blue-500 px-6 py-3 font-medium text-white hover:bg-blue-600"
        >
          Sign in with Google
        </button>
      </div>
    </main>
  );
}
