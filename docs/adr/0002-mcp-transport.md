# ADR 0002: Local MCP server over Streamable HTTP

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decided by:** project owner
- **Linear:** YIN-26 (Implement typed MCP resources and tools)

## Context

SocialithOS exposes its application services to MCP clients such as Claude Code and Codex. The first surface (YIN-26) reads one workspace and its assets, and writes drafts. It is described in [MCP_SPEC.md](../MCP_SPEC.md).

The constraints:

- The main process owns the SQLite database and the asset folders ([DATABASE.md](../DATABASE.md)). Restore closes the store and renames files on disk. On Windows a rename fails while another process holds the file open.
- UI, MCP and agents must call the same application services (`AGENTS.md`, ARCHITECTURE §1).
- Integrated CLI sessions (YIN-27, YIN-46) will start Claude Code or Codex from the app. The app can then write the client configuration itself.
- Every MCP client and every tool input is untrusted (ARCHITECTURE B4, SECURITY T7).
- Permission grants, the audit trail and a UI to turn MCP on are not built yet (YIN-28).

ARCHITECTURE §6 left the transport open. SECURITY T7 leaned toward stdio.

## Decision

1. **Transport:** Streamable HTTP, served by the Electron main process on `127.0.0.1`. The endpoint is `http://127.0.0.1:47821/mcp`, and the port can be changed.
2. **Off by default** until YIN-28. The server starts only when the user sets environment variables, and it serves exactly one workspace.
3. **SDK:** the official MCP TypeScript SDK v2 split packages, pinned exactly:
   - `@modelcontextprotocol/server` 2.5.0, a runtime dependency packed in `app.asar`;
   - `@modelcontextprotocol/client` 2.5.0, used by the tests only.

   Both are Apache-2.0. `@modelcontextprotocol/node` is not used, because it pulls in hono. A small `node:http` to fetch adapter in `src/main/mcp/http.ts` replaces it. The SDK serves the 2026-07-28 protocol revision statelessly, and also answers clients on the 2025 revisions.

## Rationale

- **One process owns the data.** The database, the asset files, migrations and restore stay in main. No second process opens the same files.
- **One set of services.** MCP tools call the services in `src/main/services/`, in the same process as the UI.
- **It fits the integrated sessions.** In YIN-27 and YIN-46 the app starts the CLI and writes its MCP configuration with a per-session token. That needs a server that is already running.
- **The SDK has the checks.** It ships helpers to validate the `Host` and `Origin` headers against loopback names.
- **Both target clients support it.** Claude Code (`claude mcp add --transport http ... --header "Authorization: Bearer ..."`) and Codex (`[mcp_servers.<name>]` with `url` and `bearer_token_env_var`) connect to HTTP servers with a bearer token.

## Alternatives considered

| Option | For | Against |
| --- | --- | --- |
| **stdio** (the client starts `SocialithOS.exe --mcp`) | No network surface. No token. Works while the app is closed. | A second, windowless Electron process opens the same SQLite database. Restore cannot rename files that process holds open on Windows. Migrations and UI freshness get harder with two writers. One full Electron process per client session. Reading stdin in Electron's main process on Windows needs a spike. |
| **Streamable HTTP in main** (chosen) | One process owns the database and services. Fits the integrated sessions. SDK helpers for `Host` and `Origin`. | The app must be running. A loopback port is a network surface (SECURITY T7). |

## Trade-offs accepted

| Area | Cost of choosing HTTP | Mitigation |
| --- | --- | --- |
| Availability | MCP clients fail while the app is closed. | Accepted. Integrated sessions start from the app anyway. |
| Network surface | Web pages and other local processes can reach a loopback port. | Bind to `127.0.0.1` only. Refuse a non-loopback `Host`, any `Origin` header, any path other than `/mcp`, a missing or wrong bearer token, and bodies over 1 MiB. See SECURITY T7. |
| Token | The token lives in the user's environment and in client configuration files. | The user provides it. The app never stores, logs or returns it. Residual risk in SECURITY §7. |
| Permissions | One token gives every tool on one workspace. There are no per-tool grants yet. | Off by default. The tools only read the workspace and write drafts. Nothing public. Grants and audit in YIN-28. |
| SDK version | At implementation time, 2.6.0 was too recent for pnpm's `minimumReleaseAge` policy. | Keep 2.5.0 pinned until an intentional SDK upgrade with the MCP tests. |

## Not done

- `claude mcp list` verifies the Claude Code connection. Model-driven tool calls and the Codex connection remain unverified.
- stdio was not prototyped. The Electron stdin spike on Windows was not run.

This ADR records an owner decision, not a measured comparison.

## Consequences

- This ADR answers ARCHITECTURE §6, question 3.
- SECURITY T7 is mitigated with the checks listed above.
- YIN-28 adds the UI switch, token management, per-tool grants and the audit trail. Until then the server stays off unless the environment turns it on.
- YIN-27 and YIN-46 write the client configuration with a per-session token.

## Revisit if

- a target client cannot connect over HTTP with a bearer token;
- users need MCP while the app is closed;
- a loopback risk is found that the request checks cannot close;
- the SDK changes its HTTP transport in a way the adapter cannot follow.
