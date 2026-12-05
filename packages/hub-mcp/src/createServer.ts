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
        "Daybreak Hub: personal tasks, learning paths, habits and time tracking. Tasks have an area (work or personal) and a kind (task, learning or trip). Call hub_overview first. Use ids from tool results. Confirm with the user before deleting.",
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
