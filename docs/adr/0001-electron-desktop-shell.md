# ADR 0001: Electron as the desktop shell

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decided by:** project owner
- **Linear:** YIN-18 (Compare Electron and Tauri), parent YIN-4

## Context

SocialithOS is a local-first desktop app. Its main process has to run, on the user's machine:

- embedded Codex and Claude Code sessions through their official CLIs (`node-pty`, `xterm.js`);
- a typed MCP server and a local API (MCP TypeScript SDK, Fastify, Zod);
- local persistence (SQLite, Drizzle) and credentials in the OS keychain;
- rendering and automation tooling (FFmpeg, Playwright; Remotion was planned then, see [ADR 0009](0009-reel-animation-engine.md)).

The stack in `AGENTS.md` is Node-based end to end, and the same application services must serve the UI, MCP and background jobs. The shell must also keep a hard boundary between the renderer and everything that touches secrets, files and subprocesses.

## Decision

Use **Electron** (with electron-vite and electron-builder). Tauri is not adopted.

## Rationale

- **One language and runtime for the core.** The AI adapters, MCP server, job runner and database layer already run on Node. With Electron they run in the main process directly. With Tauri they would need a Node sidecar next to a Rust core, which means two toolchains, a process boundary to secure and a second place for business logic. `AGENTS.md` requires domain logic to stay independent of the shell and shared by UI, MCP and workflows; a single TypeScript codebase makes that simplest.
- **Same engine on every OS.** Electron ships its own Chromium, so rendering and CSS behave the same on Windows and macOS. Tauri uses the system webview (WebView2, WKWebView), which differs per platform and per OS version.
- **Packaging is a known path.** electron-builder is already the baseline in `AGENTS.md` for Windows and macOS installers.
- **Cheap to change later.** The renderer is plain Vite and React. Only `apps/desktop/src/main` and the future preload are Electron-specific, so a move to Tauri would touch those, not the UI.

## Trade-offs accepted

| Area | Cost of choosing Electron | Mitigation |
| --- | --- | --- |
| Security | The shell bundles Node and Chromium, so a renderer compromise is more serious if the boundary is weak. The security posture depends on configuration, not on the framework default. | Keep `contextIsolation` on, `nodeIntegration` off and the renderer sandboxed. Strict CSP. Block navigation and new windows. Validate every IPC message. Expose secrets and the filesystem only through narrow, typed IPC. Tracked in YIN-19 (threat model) and YIN-25 (secure shell). |
| Updates | Chromium security fixes arrive only when Electron is upgraded. | Keep Electron on a supported major and upgrade on security releases. |
| Size and memory | Larger installers and higher memory use than a system-webview shell. | Accepted. Revisit if it blocks adoption. |
| macOS | Signing and notarization are required for distribution. | Deferred with the macOS build, which is out of CI scope for now. |

## Not done

The issue asked for a prototype of filesystem and subprocess access on macOS and Windows. That comparison was **not performed**:

- Only Electron has been built, and only verified on Windows: sandboxed renderer, context isolation, no Node integration, CSP without violations, navigation blocked.
- Tauri was not prototyped.
- macOS was not tested (the CI job was removed for now).

This ADR records an owner decision, not a measured comparison.

## Consequences

- YIN-23 (monorepo and CI) and the desktop shell already follow this decision.
- YIN-19 (threat model) and YIN-25 (secure shell) take the Electron boundaries as given: renderer, main, preload and the IPC between them.

## Revisit if

- installer size or memory use becomes a real adoption blocker;
- an Electron boundary risk found in the threat model cannot be mitigated;
- macOS packaging or notarization turns out to be disproportionately costly.
