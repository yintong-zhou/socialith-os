---
type: handoff
date: 2026-12-21
status: in corso
seq: 2
prev: docs/handoff/2026-12-20-agent-area.md
tags: [agent, settings, codex, claude-code, sign-in, orca, ui, i18n]
---

# Handoff: AI agents setup in Settings, and the next step: categorize Settings

## Obiettivo

Configure Codex and Claude Code the same way, as Orca does:
- detect the executable;
- detect the subscription already signed in on the user's usual profile;
- sign in to the SocialithOS profile;
- check the sign-in without running a model.

Setup lives in **Settings**, not in a work area. Next goal: restructure Settings into categories. Many sections with different configurations will arrive, and one long page does not scale.

## A che punto siamo

- **Done, verified, NOT committed.** The changes are on branch `zhouyintong96/yin-51-validate-two-niches-and-launch-parallel` and have no Linear issue. The user has not yet said whether to open an issue and a dedicated branch. Ask them.
- **Checks:**
  - `pnpm lint`: 0 errors, plus the 6 existing chart warnings.
  - `pnpm typecheck`: passes.
  - `pnpm test`: 35 files passed, 2 skipped.
  - `pnpm build`: passes.
- **Settings page today, in order:**
  1. Profile.
  2. **AI agents.** One card each for Codex and Claude Code, with the same 3 numbered steps:
     - Executable, with ✓ only if the executable responds.
     - Sign in with your subscription: the PowerShell command and a **Sign in** button.
     - Check sign-in: the SocialithOS profile plus the usual profile, and the plan.
     - A "Ready" or "Setup needed" badge.
  3. OpenRouter.
  4. MCP access.
- **Agent removed from the main nav.** The "Open Agent" links now go to `settings`.
- **Codex conversation and Claude terminal are not mounted.** They are in `codex-conversation.tsx` and `claude-terminal.tsx`. The user wants them in a work section, "not here". The section has not been chosen. My proposal: a side panel in Content Studio.
- **Not verified live:**
  - Clicking **Sign in**, which opens a PowerShell window. Only the `-EncodedCommand` round-trip was tested.
  - The packaged build.

## Cosa abbiamo provato che NON ha funzionato

- **A Claude chat "like Codex" (`claude -p`, stream-json, Agent SDK).** Not done and not to be done. ADR 0005 and Anthropic's terms forbid an app sending requests on a Pro/Max/Team subscription. The only route to a real Claude chat is a Console API key, which is metered. That needs a new ADR and the user's approval.
- **Reusing `~/.claude` and `~/.codex` for sessions, as Orca does.** Rejected: it breaks the isolation in ADR 0005, letting the user's plugins, hooks and memory into sessions. The usual profile is only **shown**.
- **Codex "Check sign-in" as an empty turn through app-server**, the old approach. It appended an entry to the conversation. Replaced with `codex login status`.
- **The `claudeAvailable` gate on the whole Claude card.** In packaged builds the card disappeared, leaving only text. The gate now applies only to `startClaudeSession`.
- **Codex and Claude cards with different layouts depending on state.** They looked like two different integrations. Replaced with fixed steps, always visible.

## Problemi incontrati e come li abbiamo risolti

- **`z.unknown()` in `z.object` rejects a missing key** in this Zod version. CLIs without `subscriptionType` came out as `unavailable`. Fix: `z.unknown().optional()` in `claude.ts`.
- **`codex login status` prints to stderr and exits 1 when signed out.** The parser reads stdout plus stderr.
- **`codex login status` on the dedicated profile needs `-c cli_auth_credentials_store="keyring"`.** Without it, it reads the wrong storage. The usual profile is read without it, so the user's own config applies.
- **The user's screenshot showed no status rows.** Their dev app was running an old main process, even though the renderer had updated. Restart `pnpm dev` completely.
- **Python is not available in Bash**, because the Microsoft Store alias intercepts it. Use Edit, sed or node.

## Decisioni prese

- **Setup only in Settings.** No control there starts a model or a session.
  - Rejected: a separate "Agent" area in the nav.
- **Subscription detection reads the usual profile with the saved or detected executable.** It now runs the discovered executable, but only with the status command.
  - Rejected: no detection until the executable is chosen.
- **Only `status` and `plan` reach the renderer.** Never the email, `orgId` or `orgName`. The plan is validated with `/^[a-z_]{1,20}$/`.
- **Sign in opens a separate PowerShell window**, using `-EncodedCommand`, detached, with `platformEnv()`. The IPC accepts only `'codex' | 'claude'`, and main builds the command from saved settings.
  - Rejected: sign-in inside the embedded terminal, which would pass the code through IPC.
- **The conversation and the terminal were moved into unmounted components**, not deleted.
  - Rejected: deleting them, because the user wants them in another section.
- **`account-status.tsx` was deleted.** I had created it in this session and it was untracked. It is merged into `agent-page.tsx`.

## File toccati

- `apps/desktop/src/shared/agent.ts`: `AgentAccount` and `AgentAccounts` types, added to `AgentSettings` and `ClaudeSettings`. `ClaudeSettings.available` removed.
- `apps/desktop/src/main/agents/claude.ts`: `parseClaudeAccount` and `readClaudeAccount`. `parseClaudeAuth` and `readClaudeAuth` are now wrappers around them.
- `apps/desktop/src/main/agents/codex.ts`: `parseCodexLogin` and `readCodexLogin`.
- `apps/desktop/src/main/agent-ipc.ts`:
  - `inspect` and `inspectClaude` return `account` and `usual`.
  - `openSignIn` and `signInArgs` are new, on channel `agent:open-sign-in`.
  - The Claude gate applies only to sessions.
- `apps/desktop/src/shared/ipc.ts`, `apps/desktop/src/preload/index.ts`: `openAgentSignIn`.
- `apps/desktop/src/main/agents/codex.test.ts` (new), `claude.test.ts`, `agent-ipc.test.ts`: tests for account parsing and `signInArgs`.
- `apps/desktop/src/renderer/src/features/agent/agent-page.tsx`: `AgentPage` plus `AgentSetup` with 3 `Step`s, the same for both agents.
- `apps/desktop/src/renderer/src/features/agent/codex-conversation.tsx` (new, not mounted), `claude-terminal.tsx` (terminal only, not mounted, mount it with `key={workspaceId}`).
- `apps/desktop/src/renderer/src/app.tsx`: `<AgentPage />` in the settings branch, between `ProfileSection` and `McpSettingsPage`. The `agent` route is removed.
- `apps/desktop/src/renderer/src/modules.ts`: the `agent` module is removed.
- `apps/desktop/src/renderer/src/i18n/en.ts`, `it.ts`:
  - `nav.agent` is removed.
  - The `agent.account.*` block is new.
  - "in Agent" became "in Settings".
  - The Strategy text about Claude now points to MCP access.
  - Unused keys are removed.
- Docs:
  - `docs/AGENT_RUNTIME.md`: the "Desktop AI agents (Settings)" section.
  - `docs/SECURITY.md`: T10.
  - `docs/adr/0003-local-agent-integration.md`: link only.
  - `docs/design/brand-guidelines.md`: the Agent row is removed from the icon table.

## Dove vogliamo andare

1. **Restructure Settings into categories**, ready for many future sections.
   - Today Settings is one stack in `app.tsx`, in the `active === 'settings'` branch: Profile, AI agents, OpenRouter, MCP access.
   - Propose a settings layout: a categories sidebar or tabs inside the page, with one component per category.
   - Proposed categories: **Account/Profile**, **AI providers** (Codex, Claude Code, OpenRouter), **Integrations / MCP access**. Then, as they arrive: Instagram/Meta accounts, Publishing, Notifications, Data and privacy.
   - Use one static registry, for example `settings-sections.ts` with `{ id, icon, labelKey, component }`, like `modules.ts`.
   - Read `docs/design/brand-guidelines.md` and the existing UI components first.
   - Ask whether categories should also be deep-linkable, for example `navigate('settings', 'ai')`, so the "Open Settings" links from Research and Strategy land on the right category. I recommend it.
   - Update EN and IT, and the icon table if you add icons.
2. Ask the user for a Linear issue and a dedicated branch, then commit. Use English commit messages with the Co-Authored-By line. Never push or open a PR without being asked.
3. Choose the work section for `CodexConversation` and `ClaudeTerminal`. Proposed: a panel in Content Studio.

## Da sapere prima di toccare qualcosa

- **Electron harnesses** are in `.tmp/agent-harness/`, ignored by git:
  - `settings.mjs <appDir> <outDir> <codexExe> <claudeExe>`.
  - `settings-mixed.mjs <appDir> <outDir> <claudeExe>`: Codex not chosen, Claude chosen.
  - Both use throwaway userData and status commands only, so no model usage.
  - Run `pnpm build` first.
  - Each one must first create a workspace (`createStudioWorkspace`), otherwise the Settings button does not appear.
  - Screenshots go in `.tmp/settings-shots/`.
- **Executables on this machine:** `C:\Users\zhouy\AppData\Local\Programs\OpenAI\Codex\bin\codex.exe` and `C:\Users\zhouy\.local\bin\claude.exe`.
- **Settings has no `key`.** AgentPage no longer needs `key={workspaceId}`. Only the terminal needs it, if it is mounted again.
- **The `docs/handoff/2026-12-20-*` and `2026-12-21-*` files** from other work are untracked. Do not commit them without asking.
- **The user opens and merges PRs.** Never run `gh pr create`.
