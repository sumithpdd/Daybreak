/**
 * Gemini via the Vercel AI SDK. Server only.
 * Env: HUB_GEMINI_API_KEY (required), HUB_GEMINI_MODEL (optional, comma-separated, tried in order).
 */
import "server-only";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { HubError } from "../errors";

const DEFAULT_MODELS = ["gemini-3.5-flash", "gemini-flash-lite-latest"];
const PER_MODEL_TIMEOUT_MS = 60_000;

let provider: ReturnType<typeof createGoogleGenerativeAI> | null = null;

export function geminiProvider() {
  const apiKey = process.env.HUB_GEMINI_API_KEY?.trim();
  if (!apiKey) throw new HubError("Gemini isn't set up: add HUB_GEMINI_API_KEY.", 503);
  if (!provider) provider = createGoogleGenerativeAI({ apiKey });
  return provider;
}

function models(): string[] {
  const fromEnv = process.env.HUB_GEMINI_MODEL?.split(",").map((m) => m.trim()).filter(Boolean);
  return fromEnv && fromEnv.length ? fromEnv : DEFAULT_MODELS;
}

export function thinkingOptions(modelId: string) {
  return modelId.startsWith("gemini-3") ? { google: { thinkingConfig: { thinkingLevel: "low" as const } } } : undefined;
}

/** Try each configured model until one answers in time. */
export async function withModelFallback<T>(fn: (modelId: string, signal: AbortSignal) => Promise<T>): Promise<{ result: T; model: string }> {
  geminiProvider();
  let lastError: unknown;
  for (const modelId of models()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PER_MODEL_TIMEOUT_MS);
    try {
      return { result: await fn(modelId, controller.signal), model: modelId };
    } catch (e) {
      lastError = e;
      console.warn(`[gemini] ${modelId} failed:`, e instanceof Error ? e.message : e);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All Gemini models failed");
}
