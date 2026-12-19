---
type: handoff
date: 2026-12-19
status: ready for review, committed locally
seq: 1
prev: null
tags: [socialithos, yin-15, yin-30, yin-31, editorial]
---

# Handoff · Editorial calendar and approval

## Objective

[YIN-31](https://linear.app/yintong/issue/YIN-31/implement-editorial-calendar-and-approval) takes a saved draft through review and human approval. The editorial calendar shows planned content by month and time zone. The app allows export for manual Instagram publication only with current approval.

## Current state

The local stack starts at `origin/main` commit `ac8c04d`. All three commits are local. Linear lists YIN-15, YIN-30 and YIN-31 as Backlog. YIN-24 is Done.

| Issue | Commit | Worktree |
| --- | --- | --- |
| YIN-15 · UX flow | `d97f91a` | `D:\DEVS\socialith-os-yin-15` |
| YIN-30 · Content Studio and package export | `b6bba81` | `D:\DEVS\socialith-os-yin-30` |
| YIN-31 · Calendar and approval | `c0a59c2` | `D:\DEVS\socialith-os-yin-31`, branch `zhouyintong96/yin-31-implement-editorial-calendar-and` |

YIN-31 passed `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`. Vitest reported 119 passed and four optional smoke tests skipped. Lint reported six existing chart warnings. The Electron smoke test exercised review, cancellation and confirmation of approval, Rome-to-UTC display, approved package export and rejection of the old approval after rescheduling. It used synthetic data and simulated native dialogs.

## Approaches that failed

- The first smoke launch read multiple lines from the Electron package resolver when the binary initialized. Read the final path line before passing it to PowerShell's `Start-Process` and make PowerShell stop on launch errors.
- In YIN-30, running lint alongside build caused ESLint to discover a temporary electron-vite config that disappeared before it could be read. Run lint and build sequentially on the same checkout.

## Problems and resolutions

- A draft can change while the native confirmation or destination picker is open. The main process rechecks the exact version and review before persisting a decision and before making the export visible. The final approval check and package rename share an immediate SQLite transaction.
- A wall time can be skipped or repeated during a clock change. Submission resolves a unique UTC instant from the IANA zone and rejects ambiguous or nonexistent times. The calendar's display zone only changes presentation.

## Decisions

- A review attempt binds the manual Instagram destination for the local workspace, the exact revision and ordered asset hashes, and the optional planned time. A new revision or a changed plan requires a fresh approval. Older decisions remain in history.
- Content Studio exports packages for offline review. Publishing exports packages for manual publication, with the current review ID and plan in the manifest. YIN-33 owns actual publication and the check against the connected account. YIN-34 owns persistent scheduling.
- The main process records approval after a native confirmation. MCP keeps its original draft operations and can invalidate approval by revising or archiving a draft.

## Files changed

- [Editorial service](../../apps/desktop/src/main/services/editorial.ts) and [time resolution](../../apps/desktop/src/main/services/editorial-time.ts) implement transitions and the manual export gate. [Service tests](../../apps/desktop/src/main/services/editorial.test.ts) cover time zones, stale approvals and workspace scope.
- [Desktop IPC](../../apps/desktop/src/main/editorial-ipc.ts) prompts for human approval. [Calendar](../../apps/desktop/src/renderer/src/features/editorial/editorial-calendar.tsx) and [review dialog](../../apps/desktop/src/renderer/src/features/editorial/review-dialog.tsx) expose the workflow in English and Italian.
- [Migration](../../apps/desktop/drizzle/20261219153447_editorial_reviews/migration.sql), [storage](../DATABASE.md), [workflow](../design/editorial-workflow.md), and [security](../SECURITY.md) document persistence and behavior.

## Where to go next

1. Review the local stack in order, from YIN-15 through YIN-31. The YIN-31 checkout contains all three commits.
2. If continuing away from Meta, pick up [YIN-29](https://linear.app/yintong/issue/YIN-29/build-research-and-idea-backlog). Its prerequisites are YIN-24 and the YIN-15 UX flow. Start from the UX commit for standalone research work. Use the Content Studio stack if the task includes creating a draft from an idea.
3. Keep [YIN-33](https://linear.app/yintong/issue/YIN-33/implement-publishing-adapter) waiting on the YIN-32 Meta validation. The owner paused that work. Its separate handoff is `D:\DEVS\socialith-os-yin-32\docs\handoff\2026-12-19-instagram-api-access.md`. YIN-33 also depends on YIN-31 and is a prerequisite for YIN-34.

## Before editing

- Follow the owner's instruction to keep the work local. Push and open PRs only when requested. Preserve the separate YIN-32 worktree.
- The optional Electron harness is `.tmp/editorial-smoke.mjs` with `.tmp/editorial-smoke.cjs` in the YIN-31 worktree. Build first. The harness uses an isolated temporary database and simulates confirmation and file selection.
- `D:\DEVS\socialith-os` is a separate checkout on `main` at `9d77796`. Check the worktree and base commit before editing or running migrations.
