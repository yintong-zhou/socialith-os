---
type: handoff
date: 2026-12-18
status: committed, awaiting push and PR
seq: 1
prev: null
tags: [socialithos, yin-28, yin-27, mcp, security, audit]
---

# Handoff: Agent permissions and audit trail (YIN-28)

Related chain: the YIN-27 handoff lives in the other worktree, `D:\DEVS\socialith-os-sha1\docs\handoff\2026-12-18-local-agent-adapter.md`.

## Objective

[YIN-28](https://linear.app/yintong/issue/YIN-28/add-agent-permissions-and-audit-trail) gives agents least-privilege access to the MCP server. Access is denied by default, granted per client and per tool, and every allowed or denied call is audited without leaking secrets. Acceptance criteria: denied-action and audit tests. This closes SECURITY T9, T12 and T20 for MCP and unblocks YIN-37 (workflow runner) and YIN-42 (release security review).

## Current state

- Implemented locally on branch `zhouyintong96/yin-28-add-agent-permissions-and-audit-trail` in worktree `D:\DEVS\socialith-os-yin-28`, based on merged PR #5. Committed locally, **not pushed**.
- MCP tools and resources default to an empty grant, including when the listener starts with an environment bearer (`SOCIALITH_MCP_TOOLS` is opt-in, and unknown names prevent startup).
- Settings page in the desktop app: pick a workspace, start and stop the listener, grant a client a set of tools (native confirmation dialog in main, then the token goes to the clipboard), revoke clients, and view recent audit events.
- App-issued tokens expire after 1 hour. Only SHA-256 hashes are kept, in memory, and compared with `timingSafeEqual`.
- Audit table `agent_audit_events` is append-only, with SQLite triggers blocking UPDATE and DELETE. It records workspace, actor, operation, target and outcome, and never stores tokens, prompts, arguments or results. Draft mutations and their success event commit in one transaction. If the audit write fails, the draft is rolled back.
- Verified: lint (0 errors, the 6 pre-existing chart warnings), typecheck, 101 tests, build, `db:generate` (no drift), `git diff --check`. An isolated Electron smoke test covered grant → `listTools` shows only the granted tool → read OK → `create_draft` denied → audit contains the denial and no bearer → revoke gives 401 → stop. The native dialog and clipboard were stubbed in that test.
- Linear: YIN-28 is **In Progress**. A "Local implementation" section was appended to its description. YIN-27 stays **In Progress** (model-driven smoke test still pending).
- Research note saved: `~/ai-brain/_raw/2026-12-18-mcp-request-authorization.md`.

## Approaches that failed

- Renderer calls through `window.socialith` failed typecheck (TS2339, `socialith` does not exist on `Window`). Fixed with a global declaration in `src/renderer/src/desktop.d.ts`. Do not cast `window` at each call site.
- No other approach was abandoned on YIN-28. For YIN-27's dead ends (`--ignore-user-config`, `Promise.withResolvers`, Zod JSON-RPC envelopes), see that handoff.

## Problems and resolutions

- **Symptom:** `git diff --check` reported a blank line at EOF in `src/shared/ipc.ts`. **Cause:** a trailing newline from editing. **Fix:** removed. Run `git diff --check`, and the `--no-index` check for untracked files, before declaring done.
- **Symptom:** a test Electron instance could be confused with Orca. **Cause:** Orca is also Electron. **Fix:** close test instances via CDP `Browser.close` (`.tmp/close.mjs`). Never kill `electron.exe`.

## Decisions

- **Per-client, per-tool grants, bound to one workspace chosen in main.** Rejected: one token for all tools (YIN-26 behaviour), and a workspace ID in tool input, which breaks T12.
- **In-memory token hashes with a 1-hour lifetime.** Rejected: storing tokens in SQLite or the keychain. The listener is per session, and restarting it re-issues tokens.
- **Environment bearer still supported, with an empty default grant.** Rejected: removing env startup, which is used by external clients and tests, and keeping env equal to all tools.
- **Append-only audit enforced by SQLite triggers, with the success event in the same transaction as the mutation.** Rejected: best-effort logging after the mutation, because it can lose events.
- **The token is delivered through the clipboard after native confirmation in main.** Rejected: showing the token in the renderer, which breaks T6.
- **Content approval stays out of scope (YIN-31).** No MCP tool has external side effects yet, so T8 stays Planned.

## Files changed

- `apps/desktop/src/main/mcp/access.ts` (new): token issue and auth, grants, expiry, `auditAgent`.
- `apps/desktop/src/main/mcp/settings.ts` (new): listener lifecycle, IPC handlers, confirmation dialog (en/it), audit read.
- `apps/desktop/src/main/mcp/server.ts`: per-principal tool and resource filtering, `denied`/`failed` audit at dispatch.
- `apps/desktop/src/main/mcp/http.ts`: authenticates the bearer, passes a verified principal to the SDK, `SOCIALITH_MCP_TOOLS`.
- `apps/desktop/src/main/mcp/mcp.test.ts`: denied actions, redaction, expiry, revocation, legacy and modern loopback, audit rollback.
- `apps/desktop/src/main/services/drafts.ts`: mutation and audit in one transaction.
- `apps/desktop/src/main/storage/schema.ts`, `apps/desktop/drizzle/20261218142527_agent_audit/`: `agent_audit_events` table, index and append-only triggers.
- `apps/desktop/src/main/index.ts`: wires the MCP settings in place of env-only startup.
- `apps/desktop/src/shared/mcp.ts` (new), `apps/desktop/src/shared/ipc.ts`, `apps/desktop/src/preload/index.ts`: shared MCP types and IPC channels.
- `apps/desktop/src/renderer/src/features/settings/mcp-settings.tsx` (new), `app.tsx`, `desktop.d.ts` (new), `i18n/en.ts`, `i18n/it.ts`: Settings UI and translations.
- `docs/SECURITY.md` (T6, T7, T9, T12, T20), `docs/MCP_SPEC.md`, `docs/DATABASE.md`.

## Where to go next

1. Push the branch when the owner asks. The owner opens the PR. Do not create one.
2. After merge, move YIN-28 to Done and record the PR in Linear.
3. Resume YIN-27 when asked. Rebase it onto the merged YIN-28 and pass the operator-approved tool list to the Codex session listener (an MCP request alone grants nothing). Then complete the official keyring sign-in on the isolated Codex profile, check included-only quota, and run one model-driven synthetic workspace read. Close YIN-27 only if that passes.

## Before editing

- Two worktrees, two branches. YIN-28 is `D:\DEVS\socialith-os-yin-28`. YIN-27 is `D:\DEVS\socialith-os-sha1`. `D:\DEVS\socialith-os` is clean `main`. Check the branch and `git status` before every edit.
- The Electron smoke script was run inline (`node --input-type=module`) and is **not saved** in the repo. Recreate it from the flow in "Current state" if needed. It needs `pnpm build` first and an isolated `userData`, and it must strip `SOCIALITH_MCP_*` and `ELECTRON_RUN_AS_NODE` from the environment.
- The 6 lint warnings in `components/charts/*` are pre-existing (Bklit). They are not regressions.
- Commits, pushes, new dependencies and destructive operations need the owner's approval.
