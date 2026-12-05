# Connect LLMs: Claude, Cursor, ChatGPT

Everything goes through the hub API with an opaque token. No Firebase or Gemini
keys ever go to the LLM app.

## 1. Create a token

Sign in, open **🔌 Connect** (`/mcp`), choose a label and whether it can add
and change things, and create it. Copy the `hubmcp_…` token; it's shown once.
Revoke it on the same page at any time.

## 2a. Claude, Cursor, other MCP clients

- **URL:** `https://<your-site>/api/mcp` (not `/mcp`, which is the token page)
- **Header:** `Authorization: Bearer hubmcp_…`

Claude Desktop or Cursor config:

```json
{
  "mcpServers": {
    "daybreak-hub": {
      "url": "https://<your-site>/api/mcp",
      "headers": { "Authorization": "Bearer hubmcp_…" }
    }
  }
}
```

Restart the app after adding it.

## 2b. ChatGPT

ChatGPT's own MCP connectors expect OAuth, which the hub doesn't offer yet. Use
a **Custom GPT Action** instead:

1. ChatGPT → Explore GPTs → Create → Configure → **Create new action**.
2. **Import from URL:** `https://<your-site>/api/v1/openapi.json?profile=gpt`
3. **Authentication:** API Key → Bearer → paste the token.
4. Instructions, for example: “You manage my Daybreak Hub. Tasks have an area
   (work or personal) and a kind (task, learning or trip). Call getOverview first.”

The GPT spec has the everyday operations. The full spec is at `/api/v1/openapi.json`.

## Tools

| Tool | Scope | What it does |
|---|---|---|
| `hub_overview` | read | Today: open tasks by area, due, overdue, timer, habits, learning paths |
| `list_boards` | read | Boards, columns, your role and sharing |
| `list_tasks` | read | Filter by area, kind, state, board, path, due dates, text |
| `review_tasks` | read | Why tasks are open, duplicates, related tasks, habit trends |
| `list_goals` | read | Goals and progress from linked tasks |
| `suggest_fields` | read | Draft a title, description and icon. Nothing is saved |
| `get_task` | read | One task in full |
| `list_learning_paths` | read | Paths with steps and progress |
| `get_day` | read | A day: completed tasks, time, habits, notes |
| `list_habits`, `list_activities`, `list_tags` | read | Lookups |
| `create_task` | write | New task with area and kind |
| `quick_add_task` | write | Plain-language note → task (Gemini) |
| `update_task`, `complete_task` | write | Change or finish a task |
| `delete_task` | write | Needs `confirm: true` |
| `create_learning_path`, `add_learning_step` | write | Paths and steps |
| `start_timer`, `stop_timer`, `log_time` | write | Time tracking |
| `check_in_habit` | write | Habit check-in with streak |
| `add_daily_note`, `summarise_day` | write | Daily log |

The in-app ✨ chat uses the same tools with Gemini.

## Example prompts

- “Add a work task to send the Aggreko deck to James by Friday, high priority.”
- “Create a personal learning path for Rust with 5 steps and the Rust book as a resource.”
- “What did I finish yesterday, and how long did I spend on demos?”
- “Start a timer on Deep work for the Lithia demo task.”
