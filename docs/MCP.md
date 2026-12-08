# Connect LLMs: Copilot, Claude, ChatGPT

Everything goes through the hub API with an opaque token. No Firebase or Gemini
keys ever go to the LLM app. The screen at `/mcp` creates the token and shows
the steps, an FAQ, example prompts, and the instructions to paste.

## 1. Create a token

Sign in, open **🔌 Connect** (`/mcp`), pick a label (copilot, claude, or
chatgpt), leave **Can add and change** on, and create it. Copy the `hubmcp_…`
token. It is shown once. Revoke it on the same page at any time.

The server URL is `https://<your-site>/api/mcp`. The token page is `/mcp`.

## 2a. GitHub Copilot (VS Code)

1. Command Palette, **MCP: Add Server**, type **HTTP**.
2. URL: `https://<your-site>/api/mcp`.
3. In `mcp.json`, set the header and use Agent mode in Copilot Chat:

```json
{
  "servers": {
    "daybreak-hub": {
      "type": "http",
      "url": "https://<your-site>/api/mcp",
      "headers": { "Authorization": "Bearer hubmcp_…" }
    }
  }
}
```

## 2b. Claude

On claude.ai or in the Claude app: Settings, Connectors, **Add custom connector**.
URL as above. Sign-in method **API key**, send as **Authorization: Bearer**, and
paste the token only (Claude adds the word Bearer).

Claude Desktop's `claude_desktop_config.json` uses `mcpServers` and the full
`Authorization: Bearer hubmcp_…` header. Restart Claude after saving. Cursor
uses that same shape.

## 2c. ChatGPT

ChatGPT connectors expect OAuth, which the hub does not offer. Use a Custom GPT
Action until those GPTs retire (scheduled 11 December 2026). The same token
keeps working in Copilot and Claude.

1. Explore GPTs, Create, Configure, **Create new action**.
2. Import from URL: `https://<your-site>/api/v1/openapi.json?profile=gpt`
3. Authentication: API Key, Bearer. Paste the token only, without the word Bearer.
4. Paste the ChatGPT instructions from `/mcp`.

The GPT spec includes review, goals, OKRs, learning paths, create, update, and complete. The full spec is at
`/api/v1/openapi.json`.

Claude and Copilot get the learning-path rules from the MCP server. ChatGPT does not, so paste the ChatGPT instructions from `/mcp`. Do not mark a step done unless you say the evidence exists. An OKR is linked only when its text already matches. Iwoot and DevFest London are personal, not work. Google I/O Connect Berlin 2026 is a completed personal trip. Leave it done unless you ask to reopen it. An event keeps sessions and learnings in its checklist (role session or learning). Do not create a second list for the same items.

## Tools

| Tool | Scope | What it does |
|---|---|---|
| `hub_overview` | read | Today: open tasks by area, due, overdue, timer, habits, learning paths |
| `list_boards` | read | Boards, columns, your role and sharing |
| `list_tasks` | read | Filter by area, kind, state, board, path, due dates, text |
| `review_tasks` | read | Why tasks are open, duplicates, related tasks, habit trends |
| `list_goals` | read | Goals, their descriptions, and the tasks that count. 100 percent means every linked task is done |
| `list_okrs` | read | Existing OKR objectives and key results. Link `okrId` only when the text matches |
| `update_goal` | write | Change a goal. Set status to done when it is achieved |
| `suggest_fields` | read | Draft a title, description and icon. Nothing is saved |
| `get_task` | read | One task in full |
| `list_learning_paths` | read | Paths with the goal sentence, resources, and ordered steps (stage, notes, due date, goal, OKR) |
| `get_day` | read | A day: completed tasks, time, habits, notes |
| `list_habits`, `list_activities`, `list_tags` | read | Lookups |
| `create_task` | write | New task with area and kind |
| `quick_add_task` | write | Plain-language note → task (Gemini) |
| `update_task`, `complete_task` | write | Change or finish a task |
| `delete_task` | write | Needs `confirm: true` |
| `create_learning_path`, `update_learning_path`, `add_learning_step` | write | Create or change a path, or add an open step. `update_task` changes a step |
| `start_timer`, `stop_timer`, `log_time` | write | Time tracking |
| `check_in_habit` | write | Habit check-in with streak |
| `add_daily_note`, `summarise_day` | write | Daily log |

The in-app ✨ chat uses the same tools with Gemini.

## Example prompts

- "What is left on my learning path, which goal each step belongs to, and which OKRs are actually linked?"
- "Add a note to the step I name. Do not mark it done."
- "What is open, which titles are duplicates, and which goals are not finished?"
- “Help me brainstorm tasks for this goal. Do not save any until I say yes.”
- “Close the Cineworld cancellation, then tell me if the spending goal is achieved.”
- “Add a work task to send the Aggreko deck to James by Friday, high priority.”
