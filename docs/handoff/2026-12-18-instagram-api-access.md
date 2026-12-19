---
type: handoff
date: 2026-12-18
status: waiting for the owner's test account run
seq: 1
prev: null
tags: [socialithos, yin-32, yin-33, instagram, meta-api, adr-0004]
---

# Handoff: Instagram API access and media hosting (YIN-32)

Related: YIN-27 closed in this session. Its handoff is `docs/handoff/2026-12-18-local-agent-adapter.md`, merged in PR #7.

## Objective

[YIN-32](https://linear.app/yintong/issue/YIN-32/validate-meta-api-permissions-and-oauth) checks that SocialithOS can publish to, and read insights from, the operator's own Instagram professional accounts through official Meta APIs. It covers account types, App Review, scopes and token lifecycle. The acceptance criterion is a test account flow that has been documented and actually run. It unblocks YIN-33 (publishing adapter) and YIN-35 (insights).

## Current state

- Closed this session:
  - **YIN-28:** Done (PR #6).
  - **YIN-27:** Done (PR #7). Codex turns get MCP access only through an operator-approved `mcpTools` list, with an audited grant per turn. The live model-driven smoke test passed with owner approval.
- **YIN-32 is In Progress.** The work is in worktree `D:\DEVS\socialith-os-yin-32` on branch `zhouyintong96/yin-32-validate-meta-api-permissions-and-oauth`. Two local commits, `7f858ef` and `11b62ae`, are rebased on `ac8c04d` (main with YIN-27) and **not pushed**.
- **`docs/INSTAGRAM_API.md`** records each finding with its source and a status: documented, inferred, or needs a real account. Section 1 proposes Instagram Login with an operator-owned app for the pilot. **This is still Proposed: the owner has not chosen the API path.** Section 5 is the test account runbook. **The owner has not run it yet.**
- **ADR 0004 is Accepted** by the owner. Its consequences are already in the docs: boundary B9 in ARCHITECTURE, threat T21 in SECURITY, and the open question closed in PRD §8.
- **Linear:** the YIN-32 description holds the research status. YIN-27 and YIN-28 have their PRs attached.
- **Vault note:** `~/ai-brain/_raw/2026-12-18-meta-instagram-api-access.md`.

## Approaches that failed

- **`python` is not on PATH** in Git Bash; it points to the Microsoft Store alias. Scripted edits that called it did nothing and left conflict markers in place. Use `node` for scripted file edits.
- **Patching CRLF files with LF anchors.** Text anchors containing `\n` never match in `docs/*.md`, which use CRLF, so the first patch of ARCHITECTURE.md failed. Normalize anchors to the file's line ending before matching.
- **The first live Codex run attempt was blocked.** The 5-hour window was at 100% with `workspace_owner_credits_depleted`. Waiting for the window to reset worked. The free reset credit was deliberately not used.
- **Research claims that did not hold up:**
  - Resumable upload is not stated to be video-only. It is described for videos and limited to Facebook Login for Business.
  - The daily quota appears as both 100 and 50 in Meta's docs. Neither number is used; the runbook reads `quota_total`.

## Problems and resolutions

- **Symptom:** a conflict in `docs/SECURITY.md` when restoring YIN-27's stashed docs on top of YIN-28. **Cause:** both branches edited the threat table. **Fix:** keep the upstream row for each threat and only that branch's own row (T10). Check that no `<<<<<<<` markers remain.
- **Symptom:** a subagent's report can sound confident but be wrong. **Fix:** spot-check every claim that drives a decision against the Meta page itself. The runbook relies on the `content_publishing_limit` permission check, which was verified this way.

## Decisions

- **Pilot API path: Instagram Login with an app owned by the operator.** Proposed, not yet accepted. Rejected for now:
  - Unified Login, because the code exchange needs a server, even though Meta recommends it.
  - Facebook Login, because it needs a Facebook Page.
  - One shared SocialithOS app, because it would need a server holding the app secret.
- **ADR 0004, accepted:** an optional, operator-owned S3-compatible bucket. Only the approved version is uploaded, under a random key. Meta gets a presigned URL valid for at most 1 hour. The object is deleted once the outcome is known, with a 1-day lifecycle rule as backstop. Without a bucket, publishing stays manual. Rejected:
  - a tunnel to a local server, which breaks T7 and B4;
  - a public image host, which offers no deletion guarantee;
  - a SocialithOS relay, which would make the cloud mandatory;
  - resumable upload, which does not cover images.
- **ADR numbered 0004**, because 0003 belongs to YIN-27.
- **SECURITY and ARCHITECTURE edits were applied only after the owner accepted ADR 0004.** Before that, they were listed in the ADR as consequences.
- **No keychain store yet.** T6 storage lands with YIN-33, the first code that stores a Meta token or storage key.
- **YIN-32 stays open** until the runbook has run. Docs alone don't meet the acceptance criterion.

## Files changed

- `docs/INSTAGRAM_API.md` (new): findings, the proposed path, owner decisions and the test account runbook.
- `docs/adr/0004-publish-media-hosting.md` (new): the media hosting decision, Accepted.
- `docs/ARCHITECTURE.md`: boundary B9 for operator object storage, in the diagram and the table.
- `docs/SECURITY.md`: T16 now points to the proposed token approach, and T21 covers presigned URLs, leftover objects and the storage credential.
- `docs/PRD.md` §8: media hosting moved out of the open questions.
- `AGENTS.md`: routing row for `docs/INSTAGRAM_API.md`.
- Vault: `_raw/2026-12-18-meta-instagram-api-access.md`.

## Where to go next

1. Have the owner run steps 1–6 of the runbook in `docs/INSTAGRAM_API.md` §5. Collect only non-secret output: username, `quota_total` and `quota_usage`, the insights response status, error codes, and `expires_in` from the refresh in step 6, which runs at least 24 hours later.
2. Record the results in `INSTAGRAM_API.md` (statuses in §2.2, §2.6 and §4) and in YIN-32.
3. Ask the owner to approve step 7, one test post through a presigned URL. It settles three things: whether posts from a Development-mode app are publicly visible, whether Meta accepts presigned URLs, and whether a post survives deletion of its source object.
4. Get the owner's decision on the API path, then update §1 from Proposed. Adjust the wording of PRD §4 ("publishing is manual until Meta approval") according to the result of step 7.
5. Push on request. The owner opens the PR. Close YIN-32 after the merge. Then start YIN-33, which needs owner approval for the SigV4 approach (`node:crypto` or an AWS SDK dependency) and adds the first keychain store.

## Before editing

- **Checkouts:**
  - `D:\DEVS\socialith-os` is `main` at `9d77796`, behind origin. Pull before using it.
  - `D:\DEVS\socialith-os-yin-32` is the YIN-32 worktree.
  - `D:\DEVS\socialith-os-sha1` (YIN-27) and `D:\DEVS\socialith-os-yin-28` are separate checkouts of merged branches. Remove them only with the owner's approval.
- **The Meta token never goes into a chat, a file, the repository or a log.** The runbook reads it with `Read-Host -AsSecureString` and prints only error fields.
- **Graph API version:** the runbook uses v27.0, from Meta's examples on 2026-12-18. Check the current version before running it.
- **Codex live test:** setting `SOCIALITH_TEST_CODEX_LIVE_HOME` runs a real model turn. Ask first, and check the limits with `.tmp/rate-limits.mjs` in the `socialith-os-sha1` checkout.
- **Tooling and approvals:** use `node`, not `python`. Repository docs use CRLF. Commits, pushes, new dependencies and deletions need the owner's approval. The owner opens PRs.
