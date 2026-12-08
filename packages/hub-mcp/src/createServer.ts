/**
 * Daybreak Hub MCP server. Registers every tool from the shared catalog
 * (src/server/tools/catalog.ts). The caller comes from the request context,
 * set by /api/mcp after checking the Bearer token.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { hubTools } from "@/server/tools/catalog";
import { requireScope } from "@/server/auth";
import { HubError } from "@/server/errors";
import { getCaller } from "./requestContext";

export const MCP_SERVER_VERSION = "1.0.0";

export function createHubMcpServer() {
  const server = new McpServer(
    { name: "daybreak-hub", version: MCP_SERVER_VERSION },
    {
      instructions:
        "Daybreak Hub: tasks, goals, learning paths, OKRs, habits and time. Work is a job, a client, or a colleague. Iwoot is a personal app being built. DevFest London and GDG London are personal volunteering, not work. Google I/O Connect Berlin 2026 is a completed personal trip. The owner enjoyed it and learned a lot. Leave it done unless they ask to reopen it. Do not invent tasks, hours, spend, progress, or official OKRs. Kind is task, learning, trip, or event. Event sessions and learnings live in checklistItems (role session or learning, completed is the tick). Do not create a second list. list_tags includes how many tasks use each tag. Use ids from tool results. A learning path is ordered steps (kind learning). pathOrder is the order, not the due date. A step can have a stage, notes, a due date, a goalId and an okrId. The path goal field is a sentence, not a goal record. progress.total counts steps and resources together. stepsTotal is the step count. A step due after the path target date is a continuation, not a closeout requirement. Goals are separate. Progress is finished linked tasks over all linked tasks. Set a goal done only at 100 percent. For a path, course, or study question, call list_learning_paths and list_goals. Call list_okrs when asked about OKRs. Set okrId only when an existing OKR's text matches, otherwise leave it empty. Do not mark a step done unless the user says the evidence exists. complete_task closes a step. update_task changes a step. update_learning_path changes the path sentence, description, target date, status, or resources. Confirm before delete_task.",
    }
  );

  for (const def of hubTools) {
    server.registerTool(
      def.name,
      {
        title: def.title,
        description: def.description,
        inputSchema: def.input.shape,
        annotations: { readOnlyHint: def.scope === "read", destructiveHint: !!def.destructive, openWorldHint: false },
      },
      async (args: unknown) => {
        try {
          const caller = getCaller();
          requireScope(caller, def.scope);
          const result = await def.run(caller, def.input.parse(args ?? {}));
          return { content: [{ type: "text" as const, text: JSON.stringify(result ?? null, null, 2) }] };
        } catch (e) {
          const message = e instanceof HubError || e instanceof Error ? e.message : String(e);
          return { isError: true, content: [{ type: "text" as const, text: message }] };
        }
      }
    );
  }
  return server;
}
