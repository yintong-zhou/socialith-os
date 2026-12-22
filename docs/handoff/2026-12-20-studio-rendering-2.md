---
type: handoff
date: 2026-12-20
status: ready for pull request
seq: 2
prev: 2026-12-20-studio-rendering.md
tags: [socialithos, yin-48, content-studio, rendering, electron]
---

# Handoff · Content Studio rendering and background rights

## Obiettivo

Finish YIN-48 so operators can create original Reels and carousels locally, preview the exact output, and carry the declared rights for imported backgrounds through revision, approval and manual export. [YIN-48](https://linear.app/yintong/issue/YIN-48/build-original-reel-and-carousel-renderers)

## A che punto siamo

- Worktree `D:\DEVS\socialith-os-yin-48`, branch `zhouyintong96/yin-48-build-original-reel-and-carousel`. Local HEAD and the verified remote branch point to [ae66d89](https://github.com/yintong-zhou/socialith-os/commit/ae66d89d5e656633b31b5cd3e9b04bf41fc66769). The tracked worktree is clean. YIN-48 is **In Progress** in Linear, with no pull request listed for the branch.
- Content Studio offers five layouts per format in English and Italian. Each render can use one workspace JPEG or PNG background. A licensed background requires a reference. Saved revisions, editorial review and the export manifest show the source hash and the declaration. Review identifies the affected media positions.
- Final checks passed on Windows. The standard suite reported 130 passed and 6 optional skips. Lint reported 6 existing chart warnings. The opt-in render run passed all 3 tests, covering the catalogue, previews, ordered export and background rights. Electron passed the import-to-approval-and-export flow with synthetic data. The unpacked Windows build contained the migration and Playwright and passed the Reel and carousel smoke. Drizzle reported no schema drift.

## Cosa abbiamo provato che NON ha funzionato

- Adding the DOM type library to the Node build for Playwright callbacks introduced an incompatible stream type in MCP. The decoder callback now declares only the browser interfaces it uses.
- Running the Vite build alongside ESLint let lint discover Vite's temporary configuration file just as Vite removed it. Run the build and lint sequentially.
- The package smoke initially passed a slash-delimited string to Electron ASAR on Windows. Construct the archive entry path with Node's `path.join`.

## Problemi incontrati e come li abbiamo risolti

- The pre-migration storage test originally populated its old database through the current ORM schema. It now seeds the old SQLite schema directly and verifies that the migration preserves the workspace and asset bytes.
- Final review found that declarations needed to identify the relevant attachments in mixed revisions, and that staged media could outlive a store reconnection. The review now lists the media positions for each declaration. The import checks the original connection before committing staged files, discards them if it changed, and permits retry.

## Decisioni prese

- Use the approved, sandboxed Playwright Chromium and separately installed FFmpeg/ffprobe. FFmpeg encodes generated frames. Remotion stays deferred pending the separate licensing and distribution decision.
- Accept one imported JPEG or PNG per composition, up to 8 MiB, 8,192 px per side and 24 megapixels. Chromium decodes it offline. Generated files carry an opaque provenance marker so visually identical renders with different declarations remain distinct.
- Save rights per rendered attachment and snapshot them when the revision is saved. The snapshot backs approval and export, so a later declaration cannot rewrite the history of an approved revision.

## File toccati

- `apps/desktop/src/main/rendering/` and `apps/desktop/src/shared/studio-render.ts` implement the catalogue, background decoding, validation and render QA.
- `apps/desktop/src/main/services/{studio-render,studio-media,studio,drafts,editorial}.ts` cover background verification, revision snapshots and editorial export.
- `apps/desktop/src/main/storage/` and `apps/desktop/drizzle/20261220142543_studio_background_provenance/` store and migrate provenance and test interrupted imports.
- `apps/desktop/src/renderer/src/features/content-studio/`, `features/editorial/review-dialog.tsx` and `i18n/` add the template selector, rights fields and provenance display.
- `docs/design/editorial-workflow.md`, `docs/DATABASE.md` and `docs/SECURITY.md` document the workflow and boundaries.

## Dove vogliamo andare

1. Prepare the owner’s pull request from the pushed YIN-48 branch to `main`. Include the migration, the local tool requirements, the verification results and the deferred Remotion licensing decision. [Compare on GitHub](https://github.com/yintong-zhou/socialith-os/compare/main...zhouyintong96/yin-48-build-original-reel-and-carousel)
2. Verify the pull request’s Windows CI and check the Linear issue when the PR is ready. The owner handles opening and merging pull requests.

## Da sapere prima di toccare qualcosa

- Use the YIN-48 worktree and `pnpm.cmd` from PowerShell. Use [the documented smoke commands](../design/editorial-workflow.md#local-text-rendering) with the matching Playwright headless shell and absolute paths to FFmpeg/ffprobe. The standard Turbo run skips the opt-in render tests.
- The ignored `.tmp/studio-background-e2e.mjs` harness exercises approval and export with synthetic data. The latest review screenshot is `.tmp/studio-render-e2e-Kybbn7/review-provenance.png`. The package harness is `.tmp/studio-final-package-smoke.mjs`. Its last local executable was `.tmp/yin48-final-package-864a56d90d4d49bbafbff92a712f44ec/win-unpacked/SocialithOS.exe`.
- Keep this handoff chain local. The implementation and migration are already on the remote branch.
