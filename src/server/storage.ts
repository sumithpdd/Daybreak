/**
 * Cloud Storage for hub files. Paths mirror the Firestore collections:
 *   daybreak_tasks/{ownerUid}/{taskId}/{imageId}
 * The browser never talks to Storage. The API writes with the Admin SDK.
 */
import "server-only";
import type { TaskImage } from "@/domain/types";

const PREFIX = "daybreak_tasks";

export function taskImagePath(ownerUid: string, taskId: string, imageId: string): string {
  return `${PREFIX}/${ownerUid}/${taskId}/${imageId}`;
}

function bucketName(): string | undefined {
  const name = process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  return name?.trim() || undefined;
}

async function bucket() {
  const name = bucketName();
  if (!name) throw new Error("Storage bucket is not configured.");
  const { getStorage } = await import("firebase-admin/storage");
  const { adminDb } = await import("@/server/firebase-admin");
  adminDb();
  return getStorage().bucket(name);
}

export async function saveBytes(path: string, bytes: Buffer, contentType: string, ownerUid: string): Promise<void> {
  const file = (await bucket()).file(path);
  await file.save(bytes, {
    contentType,
    resumable: false,
    metadata: { metadata: { ownerUid } },
  });
}

export async function readUrl(path: string): Promise<string> {
  const file = (await bucket()).file(path);
  const [url] = await file.getSignedUrl({ action: "read", expires: Date.now() + 15 * 60 * 1000 });
  return url;
}

export async function deleteTaskImages(ownerUid: string | undefined, taskId: string): Promise<void> {
  if (!ownerUid || !bucketName()) return;
  try {
    await (await bucket()).deleteFiles({ prefix: `${PREFIX}/${ownerUid}/${taskId}/`, force: true });
  } catch {
    /* no files, or storage is not set up in this environment */
  }
}

export function imageRecord(ownerUid: string, taskId: string, imageId: string, name: string, contentType: string, size: number): TaskImage {
  return { id: imageId, name, contentType, size, path: taskImagePath(ownerUid, taskId, imageId), ownerUid };
}
