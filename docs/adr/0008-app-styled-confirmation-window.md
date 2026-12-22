# ADR 0008: App-styled confirmation window

- **Status:** Accepted by the project owner on 2026-12-22
- **Date:** 2026-12-22
- **Linear:** No issue yet. Follows [YIN-54](https://linear.app/yintong/issue/YIN-54).
- **Supersedes:** the "native dialog" wording for **confirmations** in [ADR 0005](0005-embedded-claude-code-terminal.md) and [ADR 0006](0006-user-provided-api-providers.md). Their rule that main confirms, and that the renderer cannot skip it, is unchanged. File and folder pickers stay native.

## Context

Editorial approval, agent tool grants, MCP access, paid runs and workspace deletion were confirmed with `dialog.showMessageBox`. It is drawn by the operating system and does not follow the app's design. The owner wants the app's own design without letting the app page approve anything.

A modal inside the app page would look right and break the boundary: script injected in that page could click it.

## Decision

Main opens a separate modal window for each confirmation (`apps/desktop/src/main/confirm.ts`).

- **Its own context.** A sandboxed window with context isolation, no Node integration, the production CSP, no navigation and no new windows, in the in-memory partition `confirmation`. It shares no storage, channel, service worker or renderer process with the app page.
- **Its own channel.** Its preload exposes three calls: read the request, report the height, answer. The handlers are registered on that window's `webContents.ipc`, never on `ipcMain`, and only its top frame is accepted. Nothing is added to `window.socialith`.
- **Fail closed.** Only the boolean answer `true` approves. Closing, Escape, a crash, a failed or unfinished load, a destroyed owner and a second request while one is open all refuse.
- **Same content, plain text.** Main builds every text. The page renders it as text and never cuts the detail.
- **Cancel has the focus**, so Enter alone does not approve.
- **Theme.** Main reads `light` or `dark` from the app page. Nothing else crosses from it.

## Consequences

- The confirmation is now a web page of ours instead of an operating system control. Its safety rests on the separation above, and on the page itself: a change to `confirm.html`, its entry, its preload or `confirm.ts` is security-relevant.
- A native dialog could stack; this window refuses a second request, which the caller reports as declined.
- The custom `app://` scheme must stay without `allowServiceWorkers`.
- Dialogs, pickers and confirmations are parented to the main window, not to the focused one.
- The startup error box stays native: the app has no window at that point.

## Alternatives

- **Keep the native dialogs.** Simplest and unchanged, but it is the look the owner rejected.
- **A modal in the app page.** Rejected: the renderer could answer it.
