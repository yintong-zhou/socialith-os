---
type: handoff
date: 2026-12-20
status: pronto per review
seq: 1
prev: nessuno
tags: [yin-46, codex, agent, electron, ipc, linear]
---

# Handoff: Agent area for Codex (YIN-46)

## Obiettivo

Give the desktop app an entry point for integrated Codex sessions. Codex turns run on the selected workspace, stream their text and can be cancelled. The operator picks which MCP tools Codex may use. This closes the last open issue of milestone 03 (AI & MCP Integration), whose exit criterion is "agent draft visible in UI". The scope stays inside ADR 0003, as the user chose on 2026-12-20.

## A che punto siamo

- **Branch:** `zhouyintong96/yin-46-integrated-ai-chat-and-terminal`, commit `ca6bb21`, pushed. The PR is not open yet; the user opens it.
- **Verified live** on 2026-12-20 with Codex CLI 0.179.0 and the signed-in dedicated profile:
  - A turn granted `get_workspace` and `create_draft` streamed its reply.
  - The draft appeared in Content Studio, and the audit recorded both calls under one agent client.
  - Cancelling mid-stream stopped the text and ended the `app-server` process.
  - Quitting the app mid-turn left no orphan process.
- **Not verified live:** the 120-second timeout. Mock tests cover it.
- **Checks:**
  - `pnpm lint`: 0 errors, plus the 6 existing chart warnings.
  - `pnpm typecheck`: passes.
  - `pnpm test`: 202 passed, 7 skipped.
  - `pnpm build`: passes.
- **Linear:**
  - YIN-46 is In Progress, with a rewritten description and a verification comment.
  - YIN-56 is new, in Backlog: embedded terminal and persistent sessions.
  - Earlier in this session, parent issues were aligned: YIN-2, YIN-3, YIN-4, YIN-6 and YIN-8 are Done, and YIN-7 is In Progress.

## Cosa abbiamo provato che NON ha funzionato

- **Implementing YIN-46 as originally written.** It asked for xterm.js with node-pty, persistent sessions with resume, and embedded Claude Code. All three contradict the accepted ADR 0003:
  - The pilot uses App Server.
  - Threads are ephemeral and nothing is saved.
  - Claude Code runs in the user's own terminal.
  The work moved to YIN-56, which requires a new ADR before anything is built.
- **The first sign-in command for the dedicated profile.** Codex refuses a `CODEX_HOME` that does not exist: "CODEX_HOME points to ... but that path does not exist".
- **Opening the Agent page in the harness by switching section.** The page did not reload its settings. Use `page.reload()` instead.
- **Finding the draft in Content Studio with `getByText` or `getByLabel('Drafts')`.** The draft is an `<option>` of the Drafts menu, and the label is not associated with it. Use `main select option`.

## Problemi incontrati e come li abbiamo risolti

- **Sign-in failed on a fresh profile.**
  - Cause: Codex does not create its home folder.
  - Fix: `inspect()` in `main/agent-ipc.ts` now runs `mkdir(codexHome, { recursive: true })` before it returns the command.
- **Several Codex messages in one turn ran together**, for example "...once.Created...".
  - Cause: `item/agentMessage/delta` deltas were joined with no separator.
  - Fix: `codex-protocol.ts` reads the `itemId`, which the protocol schema marks as required, and inserts `\n\n` when it changes. There is a test for this.
- **Typecheck failed on `.mock`** in `sessions.test.ts`.
  - Cause: `setup()` returned a union type for `runTurn`.
  - Fix: it now always returns the default mock.

## Decisioni prese

- **Scope inside ADR 0003.**
  - Chosen: Codex chat on top of `runWorkspaceCodexTurn`, plus a card for Claude Code as an external client.
  - Rejected: PTY, persistence and embedded Claude Code, which went to YIN-56.
  - Why: an architectural change needs a new ADR and new native dependencies.
- **Executable chosen in a native dialog in main**, saved to `agent-settings.json` in userData.
  - Rejected: a path sent by the renderer.
  - Why: a compromised renderer could start any executable.
- **Codex home fixed in `userData/codex-home`.** The page shows the PowerShell sign-in command, `-c cli_auth_credentials_store=keyring login`.
  - Rejected: hiding the path from the renderer.
  - Why: a path is not a secret. The MCP bearer token stays in the child process environment only.
- **Native confirmation in main whenever a turn has tools**, the same pattern as the MCP grant.
  - Rejected: trusting the checkboxes in the renderer.
  - A sign-in check never gets tools.
- **One turn at a time.** The renderer creates the turn ID. Text arrives on `agent:text`. Closing the page or window cancels the turn through the sender's `destroyed` event.
- **New "Agent" area with the `square-terminal` icon**, added to the brand guide table.
  - Rejected: `sparkles`, which is an AI tell, and placing the chat inside Settings.
- **Conversation kept in React state only.** Each message is a new ephemeral thread, and the UI says so.

## File toccati

- `apps/desktop/src/shared/agent.ts`: new. Defines `CodexTurnStatus`, moved here from `codex-protocol.ts`, plus `AgentTurnStatus`, `AgentTurnRequest`, `AgentText` and `AgentSettings`.
- `apps/desktop/src/main/agents/sessions.ts` and `sessions.test.ts`: new. `createAgentSessions` handles one turn at a time, cancellation, tool confirmation and `not_configured`. Has 8 tests.
- `apps/desktop/src/main/agent-ipc.ts` and `agent-ipc.test.ts`: new.
  - Channels: `agent:inspect`, `agent:choose-codex-executable`, `agent:start-turn`, `agent:cancel-turn` and `agent:text`.
  - Also contains `signInCommand`, `turnArgs` (Zod) and the native confirmation dialog in EN and IT.
- `apps/desktop/src/main/agents/codex-protocol.ts` and its test: `itemId` separator, and the type now imported from shared.
- `apps/desktop/src/shared/ipc.ts` and `apps/desktop/src/preload/index.ts`: new channels. `onAgentText` returns an unsubscribe function.
- `apps/desktop/src/main/index.ts`: `registerAgent(..., app.getPath('userData'))`.
- `apps/desktop/src/renderer/src/features/agent/agent-page.tsx`: new. Codex, Conversation and Claude Code cards.
- `apps/desktop/src/renderer/src/app.tsx` and `modules.ts`: the `agent` module.
- `apps/desktop/src/renderer/src/i18n/en.ts` and `it.ts`: `nav.agent` and the `agent` block. Italian uses the typographic apostrophe.
- Documentation:
  - `docs/AGENT_RUNTIME.md`: new "Desktop Agent area" section, with the verification.
  - `docs/SECURITY.md`: T10.
  - `docs/adr/0003-local-agent-integration.md`: evidence table and verification line only, not the decision.
  - `docs/design/brand-guidelines.md`: icon table.

## Dove vogliamo andare

1. Once the user opens the PR, check its CI with `gh pr checks`. After the merge, check the CI on `main`.
2. After the merge:
   - Set YIN-46 to Done.
   - Set YIN-7 to Done, since all its sub-issues will be done.
   - Check that milestone 03 is complete.
   - Delete the branch, locally and on the remote, only after confirming the commit is in `origin/main`.
3. Pick the next issue with the user. The options were:
   - YIN-51: validate the two niches.
   - YIN-20 and YIN-22: manual Discovery work.
   - The milestone 05 chain, which stays blocked on YIN-32 until the user registers as a Meta developer.

## Da sapere prima di toccare qualcosa

- **The live test profile** is `%TEMP%\socialith-agent-live Dev\codex-home`.
  - It is signed in with ChatGPT, and the credentials sit in the Windows keychain.
  - The "could not create PATH aliases" warning appears only because the folder is under `%TEMP%`. It is harmless.
  - Ask the user whether to remove that login.
- **The Electron harnesses are in `.tmp/agent-harness/`** (ignored by git):
  - `agent.mjs`: a fresh profile, so no model usage.
  - `live.mjs` with modes `a`, `b` and `c`: these consume ChatGPT plan usage and need explicit approval.
  - Arguments: `<appDir> <outDir> <codexExe> <userDataDir> <mode>`.
  - Rebuild with `pnpm --filter @socialith/desktop build` before running them.
- **The app appends " Dev" to userData** when it is not packaged, including with `--user-data-dir`.
- **To count `app-server` processes**, use PowerShell `Get-CimInstance Win32_Process -Filter "Name='codex.exe'"` and filter on `*app-server*` in the command line.
- **Codex protocol schema:** generate it with `codex app-server generate-json-schema --out .tmp/codex-schema`.
- **The 7 `docs/handoff/2026-12-20-*` files** (skill-registry and studio-rendering) are untracked and not part of YIN-46. Do not commit them without asking.
- **The user opens and merges PRs.** Never run `gh pr create`.
