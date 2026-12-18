# SocialithOS: MCP Server

- **Status:** Implemented for YIN-26. Read-only tools for the workspace and its assets, and tools for drafts. Off by default.
- **Date:** 2026-12-18
- **Inputs:** [ADR 0002](adr/0002-mcp-transport.md) (transport and SDK), [SECURITY.md](SECURITY.md) (T6, T7, T8, T9, T12), [DATABASE.md](DATABASE.md) (draft tables), [ARCHITECTURE.md](ARCHITECTURE.md) (boundary B4).
- **Code:** `apps/desktop/src/main/mcp/` (`server.ts` tools and resources, `http.ts` configuration and listener), `apps/desktop/src/main/services/drafts.ts`, startup in `apps/desktop/src/main/index.ts`.

## 1. What it is

The desktop app can run a local MCP server inside its main process. An MCP client such as Claude Code or Codex connects to it over Streamable HTTP on `127.0.0.1` (ADR 0002).

- The server is bound to **one workspace**. No tool takes a workspace id, so a client cannot name another workspace.
- Tools and resources call the application services in `src/main/services/`. They never query the database themselves.
- A client can read the workspace and its assets, and create, revise and archive drafts. It cannot approve, schedule, publish or message.

## 2. Turn it on

The server is off by default. YIN-28 adds a switch in the UI. Until then, environment variables turn it on:

| Variable | Required | Meaning |
| --- | --- | --- |
| `SOCIALITH_MCP_WORKSPACE` | Yes | The workspace **name**. Unset means the server is off. The workspace with exactly this name is used. If none exists, it is created. If more than one has this name, the server does not start. |
| `SOCIALITH_MCP_TOKEN` | Yes | The bearer credential clients must send. Use at least 32 characters from the bearer token alphabet. The main process removes the variable from its environment before creating the window. |
| `SOCIALITH_MCP_PORT` | No | An integer from 1 to 65535. Default `47821`. |

The endpoint is `http://127.0.0.1:47821/mcp`. Always write `127.0.0.1`, not `localhost`: the listener is IPv4 only, and on Windows `localhost` can resolve to `::1` first.

Generate a token once:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

32 random bytes in base64url give 43 characters, above the 32-character minimum.

Set the variables in the shell that starts the app. PowerShell:

```powershell
$env:SOCIALITH_MCP_TOKEN = "<your-token>"
$env:SOCIALITH_MCP_WORKSPACE = "Demo"
pnpm dev
```

bash:

```bash
export SOCIALITH_MCP_TOKEN="<your-token>"
export SOCIALITH_MCP_WORKSPACE="Demo"
pnpm dev
```

If the server cannot start, the main process logs a diagnostic and the desktop app still opens. Common causes include an invalid token or port setting, a port already in use, and an ambiguous workspace name.

## 3. Connect a client

> [!NOTE]
> Claude Code reports the server as connected with `claude mcp list`. That check only validates the connection. The Codex setup follows the CLI documentation and still needs an end-to-end check.

**Claude Code:**

```sh
claude mcp add --transport http socialith http://127.0.0.1:47821/mcp --header "Authorization: Bearer $SOCIALITH_MCP_TOKEN"
```

In PowerShell, write `$env:SOCIALITH_MCP_TOKEN`. The shell expands the variable, so Claude Code stores the token in plain text in its configuration. A project `.mcp.json` can reference the variable instead, and Claude Code expands it when it starts:

```json
{
  "mcpServers": {
    "socialith": {
      "type": "http",
      "url": "http://127.0.0.1:47821/mcp",
      "headers": { "Authorization": "Bearer ${SOCIALITH_MCP_TOKEN}" }
    }
  }
}
```

**Codex**, in `~/.codex/config.toml`:

```toml
[mcp_servers.socialith]
url = "http://127.0.0.1:47821/mcp"
bearer_token_env_var = "SOCIALITH_MCP_TOKEN"
```

Codex reads the token from its own environment. Set `SOCIALITH_MCP_TOKEN` where Codex starts, as well as where the app starts.

The app must be running before the client connects.

## 4. Tools

| Tool | Input | Returns | `readOnlyHint` | `destructiveHint` | `idempotentHint` |
| --- | --- | --- | --- | --- | --- |
| `get_workspace` | none | The bound workspace. | `true` | n/a | n/a |
| `list_assets` | none | `{ assets: [...] }` with metadata only. | `true` | n/a | n/a |
| `list_drafts` | none | `{ drafts: [...] }` with active drafts. | `true` | n/a | n/a |
| `get_draft` | `draftId` | One draft and its latest version, including archived drafts. | `true` | n/a | n/a |
| `create_draft` | `caption`, `assetIds?` | The new draft. | `false` | `false` | `false` |
| `update_draft` | `draftId`, `caption?`, `assetIds?` | The draft with its new version. | `false` | `false` | `false` |
| `archive_draft` | `draftId` | The archived draft. | `false` | `true` | `true` |

`openWorldHint` is `false` on every tool: no tool reaches outside the app. All annotations are set explicitly, because the MCP specification defaults `destructiveHint` and `openWorldHint` to `true`.

The workspace has `id`, `name` and `createdAt`. Each draft has `id`, `workspaceId`, `createdAt`, nullable `archivedAt`, and `version` with `id`, `number`, `caption`, ordered `assetIds` and `createdAt`. Asset metadata includes the ID, workspace ID, SHA-256, size in bytes, MIME type, original filename, origin and creation time. Timestamps use ISO 8601. Tool results carry structured JSON and a JSON text fallback.

Rules:

- Every input is validated against its schema before the service runs.
- The server limits tool arguments to 32 elements before schema validation.
- `caption`: at most 2,200 characters, Instagram's caption limit.
- `assetIds`: at most 20, Instagram's carousel limit. No duplicates. Every id must be an asset of the bound workspace. The order is kept.
- `update_draft` adds a new version. Provide a caption, asset IDs or both. A field left out is copied from the latest version. An empty asset array clears the attachments. An archived draft is refused.
- `archive_draft` sets `archived_at`. Nothing is deleted. Archiving an archived draft changes nothing. It is marked destructive so that clients ask the user first.

## 5. Resources

| URI | Content |
| --- | --- |
| `socialith://workspace` | The bound workspace, as returned by `get_workspace`. |
| `socialith://drafts/{draftId}` | One draft, as returned by `get_draft`. A URI template. Listing it returns the workspace's drafts. |

## 6. Errors

Every HTTP request is checked in this order. The first failure ends the request:

| Check | Response |
| --- | --- |
| `Host` is `localhost`, `127.0.0.1` or `[::1]` (blocks DNS rebinding) | `403` |
| No `Origin` header. MCP clients are not browsers, so this closes CSRF and DNS rebinding from web pages. | `403` |
| The path is `/mcp` | `404` |
| `Authorization: Bearer <token>` matches, compared in constant time | `401` |
| The body is at most 1 MiB | `413` |

Inside a tool or resource, a service error with a safe message reaches the client as is: an unknown draft, an archived draft, or an asset outside the workspace. Any other error becomes `Request failed`, with no stack trace, path or SQL.

## 7. Security

- **T7 (loopback exposure):** bound to `127.0.0.1`, with the checks in section 6. Off by default.
- **T6 (secrets):** the token comes from the user's environment. No table has a secret column, so no tool or resource can return one.
- **T12 (workspace isolation):** one workspace per server, no workspace id in any input. The service checks that every draft and asset belongs to it, and composite foreign keys enforce the same rule in the database (DATABASE §4).
- **T8 (approval):** no tool approves, schedules, publishes or messages.
- **T9 (prompt injection):** stored captions and asset names are returned as data. The strongest write archives a draft, and nothing is deleted.
- **Not built yet:** per-tool grants, token management and the audit trail of tool calls (YIN-28, T20). Any client with the token can call every tool.

## 8. Not exposed

| Capability | Why | Owner |
| --- | --- | --- |
| Analytics and metrics | There is no metric source yet. An agent must never write metrics (SECURITY §2, metric honesty). | YIN-35 |
| Approve, schedule, publish, message | Human actions only (T8). Approval is bound to the version hash. | YIN-31, YIN-33 |
| Asset file bytes as resources | Comes with file-type validation (T19). | YIN-30, YIN-48 |
| Per-tool grants, audit, UI switch, token management | Not built. The server stays off by default meanwhile. | YIN-28 |
| Optimistic concurrency on `update_draft` | Two agents editing one draft each add a version. Add a version check if that becomes a real case. | — |
| Deleting drafts or assets | Archive only. | — |

## 9. Testing

`apps/desktop/src/main/mcp/mcp.test.ts` runs the official SDK client against both the in-process handler and an IPv4 loopback listener. It verifies modern and legacy negotiation, draft operations, workspace scope and HTTP checks with synthetic data. Run it with `pnpm test`.
