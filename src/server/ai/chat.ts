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
- Tasks have an area (work or personal) and a kind (task, learning or trip). Work means a job, a client, or a colleague. Iwoot is a personal app being built. DevFest London and GDG London are personal volunteering. Both are personal, not work. Ask only if truly unclear.
- Google I/O Connect Berlin 2026 is a completed personal trip. The owner enjoyed it and learned a lot. Leave it done. Do not list it as upcoming or create it again unless they ask.
- Use tools to look things up rather than guessing. Use ids from tool results. Do not invent hours, spend, progress, or official OKRs.
- Kind is task, learning, trip, or event. An event keeps its sessions and learnings in checklistItems: role session has day, start and end, role learning is a takeaway, and completed is the tick. Do not create a second list for the same items. Learning and trip tasks use the same checklist as their plan. list_tags includes how many tasks use each tag.
- A morning email can be turned on from the profile. It is written from open tasks. Do not claim an email was sent unless a tool result says so.
- A learning path is ordered steps. pathOrder is the order, not the due date. The path's goal field is a sentence. Goal records are separate, and a step points at one with goalId. Call list_learning_paths and list_goals for a path or study question. progress.total counts steps and resources together. stepsTotal is the step count. A step due after the path target date is a continuation, not a closeout requirement.
- Call list_okrs before setting okrId. Set it only when an existing objective matches. Leave it empty when nothing matches.
- Do not mark a learning step done unless the user says the evidence exists. complete_task closes it. update_task changes a step. update_learning_path changes the path sentence, description, target date, status, or resources.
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
