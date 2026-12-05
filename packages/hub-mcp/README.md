# hub-mcp

The Daybreak Hub MCP server, served at `/api/mcp` (Streamable HTTP, stateless).

- Tools come from `src/server/tools/catalog.ts`, the same catalog the in-app Gemini chat uses.
- Auth: `Authorization: Bearer hubmcp_…` (create on `/mcp`) or a Firebase ID token.
- Read-only tokens can call read tools only.

See `docs/MCP.md` for connecting Claude, Cursor and ChatGPT.
