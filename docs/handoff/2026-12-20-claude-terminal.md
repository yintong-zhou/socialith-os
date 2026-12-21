---
type: handoff
date: 2026-12-20
status: pronto per review
seq: 1
prev: nessuno
tags: [yin-56, claude-code, terminal, node-pty, xterm, electron, csp, adr-0005]
---

# Handoff: Embedded Claude Code terminal (YIN-56)

## Obiettivo

Let the owner use their Claude subscription (Pro/Max/Team) inside SocialithOS, as Codex already does through App Server. Anthropic's terms forbid third-party apps from routing requests through plan credentials. The only exception is a user signing in to the unmodified Claude Code binary. So the app hosts the unmodified interactive `claude` in a terminal, and the user types every message. It is a personal pilot: public distribution waits for written confirmation from Anthropic (ADR 0005).

## A che punto siamo

- **Where:** worktree `D:\DEVS\socialith-os-yin56`, branch `zhouyintong96/yin-56-embedded-agent-terminal-and-persistent`, created from `origin/main` (237175d). The upstream is unset and **nothing is committed**. The original checkout `D:\DEVS\socialith-os` is on YIN-51 and was not touched.
- **ADR 0005 accepted**, and `node-pty` 1.1.0, `@xterm/xterm` 6.0.0 and `@xterm/addon-fit` 0.11.0 approved by the owner on 2026-12-20.
- **Implemented and verified:**
  - `pnpm lint` (6 pre-existing warnings), `typecheck`, `test` (238 passed) and `build` all pass. `pnpm install --frozen-lockfile` passes.
  - End-to-end on the production renderer (real CSP), both dev and packaged `app.asar`, with no inference: login "Claude Team account", "MCP servers: 1 connected" with a session grant, auto mode "Disabled", and 0 `claude.exe` processes after End session and after quitting the app.
- **Not done:**
  - A first sign-in into a fresh `claude-home`. The e2e runs borrowed the operator's `~/.claude` through a junction.
  - A real session by the owner.
  - The commit.
  - Updating YIN-56 in Linear.
  - Persistent sessions for Codex and a general terminal, both out of scope.

## Cosa abbiamo provato che NON ha funzionato

- **A structured adapter on the subscription** (`claude -p --output-format stream-json`): rejected before writing any code. The terms forbid third-party developers from routing requests through Pro/Max credentials.
- **`--bare` for isolation:** it ignores OAuth and requires `ANTHROPIC_API_KEY`, so subscription use breaks.
- **`FORCE_COLOR=2` to avoid 24-bit colors:** Claude Code's theme still emitted RGB. CSP errors from style attributes fell from about 800 to 300 only. Replaced by an ANSI theme passed with `--settings`.
- **node-pty with the system ConPTY (the default):** `kill()` runs `child_process.fork(conpty_console_list_agent)`. In Electron that runs `process.execPath` as Node, and in the packaged exe the `runAsNode` fuse is off, so it would start a second app instance (`main/index.ts` has no `requestSingleInstanceLock`). Measured: 2 agent processes on each end and quit. Fixed with `useConptyDll: true`.
- **electron-builder with its default `npmRebuild`:** it tries node-gyp on node-pty and fails with "Could not find any Visual Studio installation".
- **`/login` inside the embedded terminal:** not offered, because the authorization code would pass through renderer IPC ("intermediate credentials").

## Problemi incontrati e come li abbiamo risolti

- **xterm.js 6 under the CSP `style-src 'self'`:** xterm creates `<style>` elements that the CSP blocks. `mirrorStyles()` in `claude-terminal.tsx` copies them into `document.adoptedStyleSheets`. The blocked elements still log CSP errors; this is expected.
- **24-bit colors drawn as inline `style` attributes (blocked):** `--settings {"theme":"dark-ansi"|"light-ansi"}`, chosen from the new `dark` field in the IPC request.
- **The PTY container measured 0×0 at start:** it was `hidden` until `status` changed. `flushSync(() => setStatus('starting'))` runs before `openTerminal()`.
- **Native load failure would crash the whole app:** node-pty is now imported lazily (`await import('node-pty')`) inside `spawn`.
- **The CLI trust dialog** defaults to "No, exit". The user must choose "Yes" the first time for each workspace folder.

## Decisioni prese

- **Unmodified interactive PTY**, rejected: `-p`/stream-json and the Agent SDK (terms), Console API key (paid; could be added later as a separate opt-in) and a general shell terminal (attack surface, no control over environment or arguments).
- **Dedicated profile:** `CLAUDE_CONFIG_DIR` = `<userData>/claude-home`, rejected: the user's `~/.claude` (it would load their plugins, hooks, global `CLAUDE.md` and memory).
- **Arguments:** `--restricted --strict-mcp-config --permission-mode manual --settings <ANSI theme>`, plus `--mcp-config` only when tools are granted and `--continue` for resume. Manual mode was chosen because the organization turns auto mode on.
- **Start gate:** `auth status --json` must report `authMethod: claude.ai` and `apiProvider: firstParty`. API keys and cloud providers are refused.
- **Environment:** the Codex allowlist (`platformEnv()` exported from `codex.ts`) plus `CLAUDE_CONFIG_DIR` and the MCP token. The `ANTHROPIC_*` variables never pass.
- **MCP:** one grant per session, confirmed in a native dialog. It expires with the usual one-hour client lifetime. Rejected: extending the grant lifetime.
- **Packaged builds:** the terminal is hidden unless the app starts with `SOCIALITH_CLAUDE_TERMINAL=1`.
- **Separate `claude-settings.json`,** rejected: extending `agent-settings.json`, which the Codex code overwrites.
- **Install and packaging:** pnpm `allowBuilds: node-pty: false` and `npmRebuild: false`, because the N-API prebuilds are enough. This departs from the first ADR draft, which said "pnpm allows its build script".
- **CSP:** the style mirror, rejected: `'unsafe-inline'`, which would break SECURITY T1.

## File toccati

- `apps/desktop/src/main/agents/claude.ts` (new): `claudeArgs`, `claudeEnv`, `parseClaudeAuth`, `readClaudeAuth`, and the `createClaudeTerminal` session manager.
- `apps/desktop/src/main/agents/claude.test.ts` (new): unit tests plus an opt-in native test (`SOCIALITH_TEST_CLAUDE_BIN`).
- `apps/desktop/src/main/agent-ipc.ts`: Claude IPC (inspect, choose, start, write, resize, end), the tool dialog generalized to Codex and Claude, the packaged gate, `before-quit` → `endAll`, and lazy node-pty with `useConptyDll`.
- `apps/desktop/src/main/agent-ipc.test.ts`: Zod schemas and the Claude sign-in command.
- `apps/desktop/src/main/agents/codex.ts`: `platformEnv()` exported, without `CODEX_HOME`.
- `apps/desktop/src/shared/agent.ts`, `shared/ipc.ts`, `preload/index.ts`: types, `claude:*` channels and the bridge.
- `apps/desktop/src/renderer/src/features/agent/claude-terminal.tsx` (new): xterm view, `mirrorStyles`, theme from tokens.
- `apps/desktop/src/renderer/src/features/agent/agent-page.tsx`: mounts `ClaudeTerminal` in place of the static card.
- `apps/desktop/src/renderer/src/i18n/en.ts`, `it.ts`: `claude*` strings and the intro.
- `apps/desktop/electron-builder.yml`: `asarUnpack: node_modules/node-pty/**`, `npmRebuild: false`.
- `apps/desktop/package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`: the three dependencies and `allowBuilds`.
- `docs/adr/0005-embedded-claude-code-terminal.md` (new, Accepted, with a Verification section). `docs/adr/0003-local-agent-integration.md`: superseded parts marked.
- `docs/AGENT_RUNTIME.md` (new section "Claude Code terminal"), `docs/SECURITY.md` (T1, T10), `docs/LICENSING.md` (node-pty, xterm, the Microsoft Terminal notice for conpty.dll and OpenConsole.exe).

## Dove vogliamo andare

1. Sign in the dedicated profile with the command shown in the Agent page (`$env:CLAUDE_CONFIG_DIR = '…\SocialithOS Dev\claude-home'; & 'claude.exe' auth login --claudeai`) and run a real session on a pilot workspace with `create_draft`. Check that the draft appears in Content Studio and that the audit trail shows the grant.
2. Review the diff, then commit in the worktree (when the owner asks). The owner opens the PR.
3. Update YIN-56 in Linear. Open follow-ups if wanted: persistent sessions for Codex, a general terminal, `requestSingleInstanceLock`, and an automated check of the packaged gate.

## Da sapere prima di toccare qualcosa

- **Work only in `D:\DEVS\socialith-os-yin56`.** Bash and PowerShell reset their working directory to `D:\DEVS\socialith-os` after each command, so use `cd /d/DEVS/socialith-os-yin56 && …`.
- **Do not remove `useConptyDll: true`:** without it, `kill()` relaunches the packaged app. Keys sent within milliseconds of a prompt appearing can be lost with the bundled ConPTY; at human speed it works.
- **CSP errors in the console are expected:** they come from the `<style>` elements and from the trust dialog. Do not "fix" them by adding `'unsafe-inline'`.
- **E2E scripts in `.tmp/`** (`e2e-claude-terminal.mjs`, `probe-*.cjs`) are not committed:
  - Usage: `node .tmp/e2e-claude-terminal.mjs <claude.exe> <claude dir> [app.asar]`.
  - They create a junction to the profile you pass. Clean up with `cmd /c rmdir` on the junction, never a recursive delete, then `claude purge -y <folder>` with the same `CLAUDE_CONFIG_DIR`.
  - The screenshots contain the email: delete them.
  - Playwright cannot drive the packaged exe because the fuses block it. Use `app.asar` with the dev Electron instead.
- **Repackaging:** `pnpm --filter @socialith/desktop package` from the worktree. Rebuild after changing main, because the e2e uses `out/`.
