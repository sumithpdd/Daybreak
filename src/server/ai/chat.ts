/**
 * In-app assistant: Gemini with the hub tool catalog. Tools run as the caller,
 * so the model can only see and change what the caller can. Read-only tokens
 * get only read tools.
 */
import "server-only";
import { generateText, isStepCount, tool, type ToolSet } from "ai";
import type { Caller } from "../auth";
import { hubTools } from "../tools/catalog";
import { geminiProvider, thinkingOptions, withModelFallback } from "./gemini";
import { dayInZone } from "@/domain/rules";
import { timezoneOf } from "../services/profile";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export async function chat(user: Caller, messages: ChatTurn[]) {
  const caller: Caller = { ...user, source: "chat" };
  const tz = await timezoneOf(caller);
  const actions: { tool: string; input: unknown; ok: boolean; error?: string }[] = [];

  const tools: ToolSet = {};
  for (const def of hubTools) {
    if (!caller.scopes.includes(def.scope)) continue;
    tools[def.name] = tool({
      description: def.description,
      inputSchema: def.input,
      execute: async (input: unknown) => {
        try {
          const parsed = def.input.parse(input);
          const result = await def.run(caller, parsed);
          if (def.scope === "write") actions.push({ tool: def.name, input: parsed, ok: true });
          return result;
        } catch (e) {
          const error = e instanceof Error ? e.message : String(e);
          actions.push({ tool: def.name, input, ok: false, error });
          return { error };
        }
      },
    });
  }

  const system = `You are the assistant inside Daybreak Hub, ${caller.name || caller.email}'s personal hub for tasks, learning paths, habits and time tracking.
Today is ${dayInZone(new Date(), tz)} (${tz}).
- Tasks have an area (work or personal) and a kind (task, learning or trip). Infer them; ask only if truly unclear.
- Use tools to look things up rather than guessing. Use ids from tool results.
- When you create or change something, say what you did in one line.
- Never delete without the user's explicit confirmation in this conversation.
- Be brief. Use short lists for several items.`;

  const { result, model } = await withModelFallback(async (modelId, abortSignal) =>
    generateText({
      model: geminiProvider()(modelId),
      abortSignal,
      providerOptions: thinkingOptions(modelId),
      system,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      tools,
      stopWhen: isStepCount(8),
    })
  );

  return { reply: result.text.trim() || "Done.", actions, model };
}
