# SocialithOS: MCP Server

- **Status:** Workspace, draft and read-only analytics tools, per-client grants, and audit history. Off by default.
- **Date:** 2026-12-23
- **Inputs:** [ADR 0002](adr/0002-mcp-transport.md) (transport and SDK), [SECURITY.md](SECURITY.md) (T6, T7, T8, T9, T12, T14), [EXPERIMENTS.md](EXPERIMENTS.md) (metric rules), [DATABASE.md](DATABASE.md) (draft tables), [ARCHITECTURE.md](ARCHITECTURE.md) (boundary B4).
- **Code:** `apps/desktop/src/main/mcp/` (`server.ts` tools and resources, `http.ts` configuration and listener), `apps/desktop/src/main/services/drafts.ts`, `apps/desktop/src/main/services/analytics.ts`, startup in `apps/desktop/src/main/index.ts`.

## 1. What it is

The desktop app can run a local MCP server inside its main process. An MCP client such as Claude Code or Codex connects to it over Streamable HTTP on `127.0.0.1` (ADR 0002).

- The server is bound to **one workspace**. No tool takes a workspace id, so a client cannot name another workspace.
- Tools and resources call the application services in `src/main/services/`. They never query the database themselves.
- A client's grant determines which tools it can use. Publishing, scheduling, messaging and approval have no MCP operation.

## 2. Turn it on

In **Settings → MCP access**, select a local workspace and start the listener. If the store is empty, create a workspace there first. Select the tools for each client and confirm in the confirmation window ([ADR 0008](adr/0008-app-styled-confirmation-window.md)) to copy a new bearer token. Paste it into the local MCP client. The app keeps only its hash in memory. A grant expires after one hour. Revoke a client to invalidate its token immediately, or stop the listener to invalidate all tokens issued by the UI. Deleting the workspace stops its listener. A new app session starts with fresh grants. Reconnecting the database during restore also invalidates the listener's grants.

The existing environment startup is available for scripted setup:

| Variable | Required | Meaning |
| --- | --- | --- |
| `SOCIALITH_MCP_WORKSPACE` | Yes | The workspace **name**. An unset value disables environment startup. A missing workspace is created, so update this value after renaming or deleting the workspace in Settings. An ambiguous name prevents startup. |
| `SOCIALITH_MCP_TOKEN` | Yes | The bearer credential clients must send. Use at least 32 characters from the bearer token alphabet. The main process removes the variable from its environment before creating the window. |
| `SOCIALITH_MCP_PORT` | No | An integer from 1 to 65535. Default `47821`. |
| `SOCIALITH_MCP_TOOLS` | No | Comma-separated tool names from section 4. Defaults to an empty grant. Unknown names prevent startup. |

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
$env:SOCIALITH_MCP_TOOLS = "get_workspace,list_drafts"
pnpm dev
```

bash:

```bash
export SOCIALITH_MCP_TOKEN="<your-token>"
export SOCIALITH_MCP_WORKSPACE="Demo"
export SOCIALITH_MCP_TOOLS="get_workspace,list_drafts"
pnpm dev
```

If the server cannot start, the main process logs a diagnostic and the desktop app still opens. Common causes include an invalid token or port setting, a port already in use, and an ambiguous workspace name.

## 3. Connect a client

> [!NOTE]
> Claude Code reported a connection with `claude mcp list`. Codex App Server read a synthetic workspace with a direct MCP tool call. Both checks ran without inference. See the [CLI compatibility matrix](AGENT_RUNTIME.md#cli-compatibility-matrix).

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
| `get_skill_instructions` | `sourceId`, `skillName` | Verified Markdown in `instructions`, with the source ID, skill name, upstream commit, audit verdict and restrictions. Reads no workspace data. | `true` | n/a | n/a |
| `lint_caption` | `caption`, `keywords?` | Caption checks: the visible first 125 characters, hashtags, links, calls to action, emoji, search terms, and a `ready`, `review` or `fix` verdict. Reads no workspace data. | `true` | n/a | n/a |
| `score_hooks` | `hooks` | `{ results: [...] }` in input order: a 0 to 100 score per hook, a `strong`, `ok` or `weak` verdict, the weakest of five checks, and dealbreaker flags. Reads no workspace data. | `true` | n/a | n/a |
| `time_script` | `script`, `wpm?`, `target?` | A beat sheet: total words and seconds, and per beat its start, duration, word count, a count of concrete markers, a `hook`, `mid`, `cta` or `hookCta` label and `hookLong` or `longBeat` flags, plus notes with ids and values. Reads no workspace data. | `true` | n/a | n/a |
| `humanize_text` | `text` | Suggested plainer text and a report: invisible characters removed or turned into spaces, typographic substitutions and lexicon swaps with counts, and structure ids with counts to rewrite by hand. Changes no draft. Reads no workspace data. | `true` | n/a | n/a |
| `check_writing` | `text` | Five 0 to 100 writing checks in a fixed order (`sentenceVariety`, `specifics`, `stockPhrases`, `typography`, `voice`) with their measurements and `tooShort` flags, an overall score, a `ready`, `review` or `fix` verdict and the weakest check. Reads no workspace data. | `true` | n/a | n/a |
| `create_draft` | `caption`, `assetIds?` | The new draft. | `false` | `false` | `false` |
| `update_draft` | `draftId`, `expectedVersionId`, `caption?`, `assetIds?` | The draft with its new version. | `false` | `false` | `false` |
| `archive_draft` | `draftId` | The archived draft. | `false` | `true` | `true` |
| `get_niche_brief` | none | `{ brief }`: the workspace's niche brief, or `null`, with its linked comparison ID, assessment, decision and timestamps. | `true` | n/a | n/a |
| `list_publications` | `limit?`, `offset?` | `{ total, publications }`: the recorded posts, newest first, each with its current 24 h, 72 h and 7-day snapshot or the state of the window. | `true` | n/a | n/a |
| `get_performance` | `days?`, `accountId?` | Medians of the 7-day snapshots with their counts, in total and by account, or by format for one account. | `true` | n/a | n/a |
| `update_niche_brief` | `niche`, `audience`, `positioning`, `voice`, `pillars`, `formats` | `{ brief }` as saved. | `false` | `false` | `false` |

`openWorldHint` is `false` on every tool: no tool reaches outside the app. All annotations are set explicitly, because the MCP specification defaults `destructiveHint` and `openWorldHint` to `true`.

The workspace has `id`, `name` and `createdAt`. Each draft has `id`, `workspaceId`, `createdAt`, nullable `archivedAt`, and `version` with `id`, `number`, `caption`, ordered `assetIds` and `createdAt`. Asset metadata includes the ID, workspace ID, SHA-256, size in bytes, MIME type, original filename, origin and creation time. Timestamps use ISO 8601. Tool results carry structured JSON and a JSON text fallback.

Rules:

- Every input is validated against its schema before the service runs.
- The server limits tool arguments to 32 elements before schema validation.
- `get_skill_instructions` takes identifiers from the [skill registry](../skills/registry.json), for example `{"sourceId":"instagram-agent-skill","skillName":"ig-caption"}`. The grant must explicitly include the tool. A missing, changed, unknown or rejected skill returns an error without its Markdown. So does a skill that the operator turned off in **Settings › Skills**, also in a session that is already open, and the error says so. The response is untrusted reference data and cannot grant permission or approve an action.
- `caption`: at most 2,200 characters, Instagram's caption limit.
- `keywords`: at most 10 search terms of 1 to 100 characters each. `lint_caption` uses the same English-tuned heuristics as the Content Studio caption checks, ported from an audited skill ([SKILL_SPEC.md](SKILL_SPEC.md)).
- `hooks`: 1 to 10 hooks of 1 to 500 characters each, trimmed. `score_hooks` uses the same English-tuned heuristics as the Content Studio hook score. It catches weak openings and does not predict views.
- `script`: 1 to 20,000 characters, trimmed, the Content Studio script limit. `wpm`: 60 to 400 spoken words a minute, 165 by default. `target`: an optional length of more than 0 and at most 600 seconds. `time_script` uses the same English-tuned estimate as the Content Studio beat sheet: timings come from word count, not from a recording.
- `text`: 1 to 20,000 characters, not trimmed. `humanize_text` uses the same English and Italian rules as the Content Studio plain writing check. It only suggests text: to use it in a caption, an agent calls `update_draft` with the version it read, which adds a version. It makes no claim about AI detection.
- `check_writing` takes the same `text`. It uses the same English-tuned heuristics as the Content Studio writing checks. Under 25 words, or under 4 sentences of 3 or more words, some checks score a neutral 50 and set `tooShort`; the Content Studio shows no verdict then. The checks describe how the text reads, not who or what wrote it.
- `assetIds`: at most 20, Instagram's carousel limit. No duplicates. Every id must be an asset of the bound workspace. The order is kept.
- `update_draft` adds a new version. `expectedVersionId` is required: the `version.id` that the client read with `get_draft` or `list_drafts`, or got back from its last write. If the draft has a newer version, nothing is written and the error asks to read the draft again. Provide a caption, asset IDs or both. A field left out is copied from the latest version. An empty asset array clears the attachments. An archived draft is refused.
- `archive_draft` sets `archived_at`. Nothing is deleted. Archiving an archived draft changes nothing. It is marked destructive so that clients ask the user first. Only the operator can restore a draft, in Publishing. Its versions, reviews and approval are kept.
- `update_niche_brief` replaces the brief's content: `niche` (1 to 200 characters), `audience`, `positioning`, `voice`, 3 to 6 `pillars` and 3 to 5 `formats` of `name`, `description` and `cadence`. It keeps the linked comparison. Changed content removes the stored AI assessment, which described the old content, and resets an operator go/no-go decision to `undecided`. The input cannot carry a decision, note, assessment, provenance or comparison: those are operator actions in the Strategy page. The largest brief is exactly the 32-element limit. The assessment returned by `get_niche_brief` is an AI hypothesis, not evidence.
- `list_publications`: `limit` is 1 to 100, 20 by default. `total` counts every recorded post, and `offset`, 0 by default, skips the newest ones to read the rest.
  - Each post has `id`, `draftId`, `revision`, `caption`, `format`, `permalink`, `publishedAt`, `timeZone`, `boosted`, `account` (`id` and `handle`, or `null`) and `snapshots` with `h24`, `h72` and `d7`.
  - A snapshot with `state: "recorded"` has `source`, `readAt`, `note` and six `metrics`. Only the newest revision is returned. Each metric has `quality` and `value`, or `quality: "missing"` and a `reason`. A missing value is never `0`. `readAt` is `null` when the operator recorded a missed snapshot. A number in a `note` is a late or replaced reading, never the snapshot value.
  - A window without a snapshot has only a `state`: `notOpenYet`, `open` or `closedWithoutReading`. The windows are in [EXPERIMENTS.md](EXPERIMENTS.md#22-snapshots).
- `get_performance` uses the same calculation as the Overview (`apps/desktop/src/shared/performance.ts`). `days` is 1 to 365, 30 by default. It covers posts that reached 7 days in that period, and posts that have not reached them yet. An `accountId` that is not in the bound workspace is refused.
  - `groupedBy` is `account`, or `format` when `accountId` is set. The `key` of a group is the account ID or the format, or `null` for posts that have none. Account groups also have a `handle`.
  - `total` and each group have `posts`, `pending` (the 7-day snapshot can still be read), `lastReadAt` (the newest reading of the group) and five `metrics`: `engagement`, `reach`, `engagementRate`, `saveRate` and `shareRate`. The rates are percentages of reach.
  - A metric has `missing` and one entry in `series` for each source that has values, with `median`, `n`, `quality` and `lastReadAt`, the newest of those `n` readings. Manual and API readings are never merged. The `n` values, `missing` and `pending` add up to `posts`.
  - `missingBecause` splits `missing` into `noSnapshot` (the window closed without a reading), `noValue` (the reading lacks a value; `list_publications` has the reason) and `reachZero` (a rate cannot be calculated when reach is 0).
  - A metric with `combinable: false` depends on reach, and the posts can come from different accounts. It is not missing: read it for one account.
  - `excluded` counts the `boosted` and `synthetic` posts left out. `unassigned` counts all posts of the period without an account.
- Reach counts unique accounts, so it must never be added up. Comparisons between posts are not randomized and show no cause.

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
| `Authorization: Bearer <token>` matches an active credential, compared in constant time | `401` |
| The body is at most 1 MiB | `413` |

Inside a tool or resource, a service error with a safe message reaches the client as is: an unknown draft, an archived draft, a draft with a newer version, or an asset or account outside the workspace. Any other error becomes `Request failed`, with no stack trace, path or SQL.

An authenticated client sees only its granted tools. Resource discovery and reads use the equivalent tool grants. For example, reading `socialith://drafts/{draftId}` needs `get_draft`. Listing draft resource IDs needs both `list_drafts` and `get_draft`. A direct attempt to call an unavailable tool or read an unavailable resource is denied and audited.

## 7. Security

- **T7 (loopback exposure):** bound to `127.0.0.1`, with the checks in section 6. Off by default.
- **T6 (secrets):** a token comes from the caller's environment or is copied by main after confirmation. The renderer receives only client IDs, tools, and expiry.
- **T12 (workspace isolation):** one workspace per server, no workspace id in any input. The service checks that every draft, asset and account ID belongs to it, and composite foreign keys enforce the same rule in the database (DATABASE §4).
- **T8 (approval):** no tool approves, schedules, publishes or messages. No tool sets a niche go/no-go decision, and no tool reads or compares another workspace's brief.
- **T9 (prompt injection):** stored captions, metric notes, asset names and verified skill instructions are returned as data. The strongest write archives a draft, and nothing is deleted.
- **T20 (audit):** SQLite stores append-only outcomes for tool calls, resource reads, and client grant changes. The workspace's Settings page shows the 50 newest events, and names the draft of each write by its current caption, read from the draft and not stored in the record. Mutations and their success records share one transaction. Records contain operation names and IDs, with unknown names replaced by a fixed label. The app excludes bearer tokens, prompts, tool arguments, resource URLs, results and error text.

## 8. Not exposed

| Capability | Why | Owner |
| --- | --- | --- |
| Writing, correcting or deleting metrics | Never. An agent only reads them (SECURITY §2, metric honesty). | — |
| Approve, schedule, publish, message | Human actions only (T8). Approval is bound to the version hash. | YIN-31, YIN-33 |
| Asset file bytes as resources | Comes with file-type validation (T19). | YIN-30, YIN-48 |
| Restoring an archived draft | The operator does it in Publishing. | YIN-77 |
| Deleting drafts or assets | Archive only. | — |

## 9. Testing

`apps/desktop/src/main/mcp/mcp.test.ts` runs the official SDK client against both the in-process handler and an IPv4 loopback listener. It verifies modern and legacy negotiation, workspace scope, permission denial, credential expiry and revocation, redaction, and rollback when the audit insert fails. Run it with `pnpm test`.
