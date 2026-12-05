"use client";

import { useState } from "react";
import { useSuggestFieldsMutation } from "@/redux/services/apiSlice";

export default function AiSuggestButton({
  subject,
  text,
  onApply,
}: {
  subject: "task" | "goal" | "board" | "tag";
  text: string;
  onApply: (draft: { title: string; description: string; icon: string | null }) => void;
}) {
  const [suggest, { isLoading }] = useSuggestFieldsMutation();
  const [error, setError] = useState("");

  const run = async () => {
    if (!text.trim()) {
      setError("Type a rough note first.");
      return;
    }
    setError("");
    try {
      onApply(await suggest({ subject, text, field: "all" }).unwrap());
    } catch (e) {
      setError(typeof e === "string" ? e : "Suggestion failed");
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={run} disabled={isLoading} className="text-xs font-semibold text-violet-700 hover:text-violet-900 disabled:opacity-50">
        {isLoading ? "Thinking…" : "✨ Suggest"}
      </button>
      {error && <span className="text-xs text-red-500">{error}</span>}
    </span>
  );
}
