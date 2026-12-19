---
type: handoff
date: 2026-12-19
status: backlog implemented and committed locally
seq: 1
prev: null
tags: [socialithos, yin-29, yin-30, yin-31, research]
---

# Handoff · Research idea backlog

## Objective

[YIN-29](https://linear.app/yintong/issue/YIN-29/build-research-and-idea-backlog) keeps source links, niches, evidence and idea status in each local workspace. The next step is to carry a saved idea into Content Studio so the operator can write an original draft with its research reference close at hand.

## Current state

- Research is committed at `087018d` in `D:\DEVS\socialith-os-yin-29`, based on the YIN-15 workflow at `d97f91a`. The branch is `zhouyintong96/yin-29-build-research-and-idea-backlog`.
- Content Studio is at `b6bba81` in the YIN-30 worktree. The YIN-31 branch includes that commit, the calendar and approval at `c0a59c2`, and the private export fix at `7845dac`. The worktrees are siblings of `D:\DEVS\socialith-os`.
- YIN-29 passed lint, typecheck, test and build. Vitest reported 114 passed and four optional skips. Lint showed six existing chart warnings. The Electron smoke test covered idea creation, search, filters, status, duplicates, workspace isolation and Italian localization.
- YIN-29, YIN-30 and YIN-31 are in Backlog in Linear. The commits are local.

## Approaches that failed

- The Windows command runner rejected a long command that embedded the smoke harness and launched it in one step. Writing the harness under `.tmp/` and launching it with a short PowerShell command worked.

## Problems and resolutions

- A duplicate submission returns the existing record and leaves the form values in place. The database enforces uniqueness per workspace, including concurrent submissions.
- The Electron smoke harness uses a synthetic workspace and a separate temporary profile because different worktrees can carry different SQLite migrations.

## Decisions

- YIN-29 started from the YIN-15 UX commit because the backlog can run independently. The linking work needs the Content Studio stack and should bring both branches together in a separate worktree.
- Duplicate identity is the normalized title and source within a workspace. The source key excludes fragments and UTM parameters. Ideas with distinct titles can cite the same source, and the original source link is retained.

## Files changed

- [Research service](../../apps/desktop/src/main/services/research.ts), [migration](../../apps/desktop/drizzle/20261219161501_research_ideas/migration.sql) and [tests](../../apps/desktop/src/main/services/research.test.ts) implement and verify persistence, deduplication and scoping.
- [Research screen](../../apps/desktop/src/renderer/src/features/research/research-page.tsx), [idea form](../../apps/desktop/src/renderer/src/features/research/idea-form.tsx) and [IPC](../../apps/desktop/src/main/research-ipc.ts) expose the workflow in English and Italian.

## Where to go next

1. Integrate YIN-29 into a worktree based on YIN-31 so the Content Studio and approval changes are available.
2. Add **Create draft** to the idea card. Open Content Studio with the idea reference visible and keep that reference when the operator saves and reopens the draft. Enforce the workspace relationship in the application and database.
3. Verify upgrades from the standalone branches and exercise the handoff in Electron.

## Before editing

- Keep work local. Commit and push only on request.
- Use `pnpm.cmd` from PowerShell and run lint before build. The optional Research harness is `.tmp/research-smoke.mjs` in the YIN-29 worktree and runs against the built app.
- Preserve the YIN-32 worktree and the separate Meta pause.
