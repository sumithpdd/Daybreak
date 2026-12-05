"use client";

import { useState } from "react";
import { useAddTaskImageMutation, useDeleteTaskImageMutation, useFetchBoardsQuery, useFetchTaskImageUrlQuery } from "@/redux/services/apiSlice";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function Thumb({ taskId, imageId, name }: { taskId: string; imageId: string; name: string }) {
  const { data } = useFetchTaskImageUrlQuery({ taskId, imageId });
  if (!data?.url) return <div className="h-16 w-16 rounded bg-gray-100" />;
  return <img src={data.url} alt={name} className="h-16 w-16 rounded object-cover" />;
}

/** Images for a saved task. Files live at daybreak_tasks/{owner}/{task}/{image}. */
export default function TaskImages({ taskId }: { taskId: string }) {
  const { data: boards = [] } = useFetchBoardsQuery();
  const [addImage, { isLoading }] = useAddTaskImageMutation();
  const [removeImage] = useDeleteTaskImageMutation();
  const [error, setError] = useState("");
  const images =
    boards.flatMap((b) => b.columns.flatMap((c) => c.tasks)).find((t) => t.id === taskId)?.images || [];

  const onFile = async (file: File | undefined) => {
    setError("");
    if (!file) return;
    if (!TYPES.includes(file.type)) {
      setError("Use a JPEG, PNG, WEBP, or GIF.");
      return;
    }
    if (file.size > 1_500_000) {
      setError("Image must be 1.5 MB or smaller.");
      return;
    }
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(new Error("Could not read that file."));
      reader.readAsDataURL(file);
    });
    try {
      await addImage({ taskId, name: file.name, contentType: file.type, data }).unwrap();
    } catch (e) {
      setError(typeof e === "string" ? e : "Could not add that image.");
    }
  };

  return (
    <div>
      <label className="text-sm font-medium text-gray-700">Images</label>
      <div className="mt-2 flex flex-wrap gap-2">
        {images.map((img) => (
          <div key={img.id} className="relative">
            <Thumb taskId={taskId} imageId={img.id} name={img.name} />
            <button
              type="button"
              className="absolute -right-1 -top-1 rounded-full bg-white px-1 text-xs text-gray-600 shadow"
              onClick={() => void removeImage({ taskId, imageId: img.id })}
              aria-label={`Remove ${img.name}`}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <input
        type="file"
        accept={TYPES.join(",")}
        disabled={isLoading || images.length >= 8}
        className="mt-2 block text-sm text-gray-600"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
