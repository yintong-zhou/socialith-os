---
type: handoff
date: 2026-12-18
status: in progress
seq: 1
prev: null
tags: [socialithos, yin-16, yin-17, yin-27, yin-28, codex, mcp]
---

# Handoff: Local agent adapter and MCP permissions

## Objective

Give SocialithOS operators access to their own local agents while keeping account data scoped to a workspace. Start with the supported Codex desktop pilot and a user-launched Claude Code MCP client. The next task adds application-controlled permissions and an audit trail at that boundary.

## Current state

- PR #5 merged into `origin/main` at `48b74b4`. YIN-26 is Done. The MCP server serves one workspace over IPv4 loopback and exposes workspace, asset and draft tools.
- YIN-16 and YIN-17 are Done. The Windows compatibility matrix and accepted ADR are in the local YIN-27 working tree. Linear records the evidence and the decision.
- YIN-27 remains In Progress by owner request. Its changes are committed locally as `b858765` in `D:\DEVS\socialith-os-sha1`, on `zhouyintong96/yin-27-implement-supported-local-agent`, rebased on `9d77796` (YIN-28 merged). Not pushed. The workspace-scoped main process service launches Codex App Server over stdio with a dedicated keyring-backed Codex home. It handles streamed text, cancellation, timeout, and per-turn MCP. A turn gets MCP only when the caller passes `mcpTools`, the operator-approved tool list. Each turn gets its own audited client grant.
- Codex CLI 0.178.0 read a synthetic workspace by direct MCP RPC in an ephemeral read-only thread. Claude Code 2.1.348 connected with `claude mcp list`. The signed-out probe confirmed that the adapter blocks turn startup before inference. Streaming, cancellation and timeout pass with a mock process.
- The model-driven smoke test remains pending. The dedicated profile `%LOCALAPPDATA%\SocialithOS\codex-smoke` is now signed in with ChatGPT (Team plan). On 2026-12-18, `account/rateLimits/read` reported the 5-hour window at 100%, `ordinaryUsageAllowed: false` and `workspace_owner_credits_depleted`, with extra credits capped at 0. No prompt has run. `.tmp/rate-limits.mjs` reads the limits without starting a thread.
- Last verification, after the rebase, passed `pnpm lint` with six existing chart warnings, `pnpm typecheck`, `pnpm test` with 111 passing tests, and `pnpm build`. The focused MCP and agent suite ran 37 tests with Codex CLI 0.179.0 and Claude Code enabled. The live model test was skipped because it is opt-in.

## Approaches that failed

- `codex app-server --ignore-user-config` exits with an unsupported-argument error on 0.178.0. Use a dedicated Codex home and verify the effective configuration through App Server.
- The regular Codex CLI profile reported an active ChatGPT sign-in, while keyring mode for the dedicated profile reported no login. The official sign-in for that profile is the supported way to prepare the live smoke test.
- `Promise.withResolvers` fails repository typechecking under the ES2023 library target. The protocol implementation uses the standard Promise constructor.

## Problems and resolutions

- Zod 4.6 rejected JSON-RPC envelopes with missing `params`, `result`, or `error` until those fields were explicitly optional. Real responses and notifications omit different fields.
- Running lint alongside build once made ESLint resolve a Vite temporary config file that vanished during the scan. Verification succeeds with lint before build.
- The direct filtered Vitest command passes the native-binary environment variables. Turbo's normal test run skips the opt-in cases when those variables are filtered out.

## Decisions

- The owner accepted App Server over stdio for integrated Codex and an external MCP client for Claude Code. The ADR compares terminal hosting, SDK and API paths, and documents subscription versus metered billing. Commercial embedding of Claude Code remains a separate decision.
- Desktop chat and terminal UI wiring are tracked in YIN-46. The pending YIN-27 smoke must use the authorized ChatGPT plan and synthetic input only.
- Proceed with YIN-28 while keeping YIN-27 In Progress. Preserve uncommitted YIN-27 changes and keep the permissions work isolated.

## Files changed on YIN-27

- `apps/desktop/src/main/agents/codex.ts` and `codex-protocol.ts` contain the adapter and JSONL lifecycle.
- `apps/desktop/src/main/agents/*.test.ts` and `apps/desktop/src/main/mcp/native-clients.smoke.test.ts` cover mock behavior and native CLI checks without inference.
- `docs/AGENT_RUNTIME.md`, `docs/adr/0003-local-agent-integration.md`, `docs/MCP_SPEC.md` and `docs/SECURITY.md` hold the approved design, compatibility matrix and updated boundary.
- The research note is in the vault at `_raw/2026-12-18-local-ai-provider-integration.md`.

## Where to go next

1. Re-read the rate limits with `node .tmp/rate-limits.mjs <codex.exe> "%LOCALAPPDATA%\SocialithOS\codex-smoke"`. If `ordinaryUsageAllowed` is still false after the 5-hour window, the binding limit is the workspace cap (reset 2027-01-01). Report it and leave the free reset credit to the owner.
2. With owner approval, run the live test: set `SOCIALITH_TEST_CODEX_BIN` and `SOCIALITH_TEST_CODEX_LIVE_HOME` to the dedicated home, then run `pnpm --filter @socialith/desktop exec vitest run src/main/agents`. It passes only if the reply contains the random workspace name and the audit trail has a successful `get_workspace` row for the turn grant.
3. If the turn completes without that audit row, check the adapter first. App Server may send a server-to-client request (tool approval or elicitation) that `onMessage` rejects with -32601.
4. When it passes, push the branch on request. The owner opens the PR. Then close YIN-27.

## Before editing

- Use `D:\DEVS\socialith-os-sha1` for the YIN-27 working tree. Check branch and status before edits. The branch is based on the merged PR #6.
- For native smoke tests, set `SOCIALITH_TEST_CODEX_BIN` and `SOCIALITH_TEST_CLAUDE_BIN` to the installed native executables. Run `pnpm --filter @socialith/desktop exec vitest run src/main/agents src/main/mcp`.
- Commits, pushes, new dependencies and destructive operations require the owner's approval.
