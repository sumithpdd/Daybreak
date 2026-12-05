/** Task images. Stored in Cloud Storage, listed on the task, owned by the board owner. */
import "server-only";
import type { z } from "zod";
import type { Caller } from "../auth";
import { requireScope } from "../auth";
import { col, newId, nowIso } from "../db";
import { badRequest, forbidden } from "../errors";
import type { TaskImageUpload } from "@/domain/schemas";
import type { TaskImage } from "@/domain/types";
import { imageRecord, readUrl, saveBytes, taskImagePath } from "../storage";
import { getTask } from "./boards";

const MAX_IMAGES = 8;
const MAX_BYTES = 1_500_000;

async function editableTask(caller: Caller, taskId: string) {
  const task = await getTask(caller, taskId);
  return task;
}

export async function addTaskImage(caller: Caller, taskId: string, input: z.infer<typeof TaskImageUpload>) {
  requireScope(caller, "write");
  const task = await editableTask(caller, taskId);
  if (task.role === "viewer") throw forbidden("You can view this task but not add images.");
  const bytes = Buffer.from(input.data, "base64");
  if (!bytes.length || bytes.length > MAX_BYTES) throw badRequest("Image must be 1.5 MB or smaller.");
  const images = task.images || [];
  if (images.length >= MAX_IMAGES) throw badRequest(`A task can have ${MAX_IMAGES} images.`);
  const ownerUid = task.ownerUid;
  if (!ownerUid) throw badRequest("This task has no owner yet.");
  const imageId = newId("img");
  const image = imageRecord(ownerUid, taskId, imageId, input.name, input.contentType, bytes.length);
  await saveBytes(image.path, bytes, input.contentType, ownerUid);
  const next = [...images, image];
  await col("tasks").doc(taskId).update({ images: next, ownerUid, updatedAt: nowIso() });
  return { image, url: await readUrl(image.path) };
}

export async function taskImageUrl(caller: Caller, taskId: string, imageId: string) {
  const task = await editableTask(caller, taskId);
  const image = (task.images || []).find((img) => img.id === imageId);
  if (!image || !image.path.startsWith(`daybreak_tasks/${task.ownerUid}/`)) throw badRequest("That image is not on this task.");
  return { url: await readUrl(image.path), image };
}

export async function removeTaskImage(caller: Caller, taskId: string, imageId: string) {
  requireScope(caller, "write");
  const task = await editableTask(caller, taskId);
  if (task.role === "viewer") throw forbidden("You can view this task but not remove images.");
  const images = task.images || [];
  const image = images.find((img) => img.id === imageId);
  if (!image) throw badRequest("That image is not on this task.");
  const { getStorage } = await import("firebase-admin/storage");
  const { adminDb } = await import("@/server/firebase-admin");
  adminDb();
  const name = process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (name) {
    await getStorage().bucket(name).file(image.path || taskImagePath(task.ownerUid, taskId, imageId)).delete({ ignoreNotFound: true });
  }
  const next: TaskImage[] = images.filter((img) => img.id !== imageId);
  await col("tasks").doc(taskId).update({ images: next, updatedAt: nowIso() });
  return { images: next };
}
