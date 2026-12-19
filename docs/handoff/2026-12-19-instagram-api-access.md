---
type: handoff
date: 2026-12-19
status: paused, owner blocked on Meta developer registration
seq: 2
prev: docs/handoff/2026-12-18-instagram-api-access.md
tags: [socialithos, yin-32, yin-33, instagram, meta-api, adr-0004]
---

# Handoff: Instagram API access, paused (YIN-32)

## Objective

[YIN-32](https://linear.app/yintong/issue/YIN-32/validate-meta-api-permissions-and-oauth) proves that SocialithOS can publish to, and read insights from, the operator's own Instagram professional accounts through official Meta APIs. The acceptance criterion is a test account flow that is documented **and actually run**. It unblocks YIN-33 (publishing adapter) and YIN-35 (insights).

## Current state

- **Paused at the owner's request on 2026-12-19.** Linear YIN-32 moved from In Progress to **Todo**: the team has no Paused or Blocked status. A comment on the issue records the blocker.
- The research is done and documented. See the previous handoff for the full picture: `docs/INSTAGRAM_API.md`, ADR 0004 (Accepted), and the ARCHITECTURE, SECURITY and PRD edits.
- Branch `zhouyintong96/yin-32-validate-meta-api-permissions-and-oauth` in worktree `D:\DEVS\socialith-os-yin-32`:
  - three local commits (`7f858ef`, `11b62ae`, `a31897c`) on `ac8c04d`, which equals `origin/main` as of 2026-12-18;
  - **not pushed**;
  - this handoff file is the only uncommitted change.
- **The runbook has not run. The blocker is Meta developer registration.**
  - The owner started "Get Started" on developers.facebook.com. The phone step said the number is "already added", and the owner found no way forward.
  - `https://developers.facebook.com/apps` always redirects to the home page, which means registration is incomplete.
- **Test account:**
  - The owner has a dedicated Instagram test account for the runbook. The username was shared in chat and kept out of the repo on purpose.
  - Not confirmed: whether it is already set to Business and public.
- **Helper script:** `.tmp/ig-check.ps1` in the worktree (gitignored) wraps runbook steps 4–6.
  - It reads the token hidden and prints only non-secret one-line results (username, quota, insights status, `expires_in`).
  - The error path was verified against the real Graph API with a fake token: `code=190`, and the token was not printed.
  - The success path is untested.
  - If `.tmp/` gets wiped, rebuild the script from runbook §5.

## Approaches that failed

- **Developer registration through "Get Started":**
  - The phone verification step answers that the number is "already added".
  - Meta's [registration page](https://developers.facebook.com/docs/development/register) does not cover this case. It documents only the four steps: terms, code to phone and email, occupation, done.
- **Opening `/apps` directly** to check whether registration was already complete: it redirects to the developers home.
- **Plain-text UI instructions for the Meta dashboard:** the owner could not follow them ("non si capisce niente"). On resume, work from screenshots of the owner's screen instead of describing menus.
- **Suggested in chat but not tried, or no result reported:**
  - the direct URL `developers.facebook.com/async/registration`;
  - checking the header (Log In, Get Started or My Apps);
  - an incognito window without extensions;
  - the number being linked to another Facebook account;
  - a screenshot, or a read-only screenshot of the browser window taken by the agent.

## Problems and resolutions

- **Symptom:** the owner asked which values to "make up" for the runbook fields. **Cause:** username, quota, insights status and `expires_in` look like inputs, but they are API outputs. **Fix:** say up front that these are real results and must never be invented. Synthetic values belong only in YIN-33 and YIN-35 tests (fixtures: quota 100 and 50, usage 0, N−1 and N, insights empty, code 10, 190/463, 190/460, `expires_in` 5184000).
- **Symptom:** the owner did not know the token. **Fix:** the token comes out of runbook steps 1–3 (App Dashboard → Generate token). Explain this before asking for results.

## Decisions

- **Use a dedicated test account, not a pilot account.** Step 7 publishes a real post, and the runbook needs a Business account, which would change a pilot Creator account (for example, the music library for Reels). Steps 4–6 test permissions and tokens, not numbers, so a new account with no followers is enough.
- **The username stays out of the repo** (AGENTS.md: real user data stays outside the repository). Docs will say "dedicated Business test account".
- **YIN-32 moves to Todo, not Backlog or Canceled.** The work is planned and only paused. Todo is the closest status available.
- **The API path decision is deferred until after steps 4–6.** Those results are what validate Instagram Login, so asking now would mean asking twice.
- **Step 7 needs a bucket first.** I recommended Cloudflare R2: S3-compatible, no egress fees, lifecycle rules, and presigning with `aws s3 presign --endpoint-url ... --expires-in 3600` without our own SigV4 code. **The owner has not answered.** Step 7 commands are not drafted yet.
- **The helper script lives in `.tmp/`, not `execution/`.** It is a one-off validation aid, and execution utilities are Python by convention.

## Files changed

- `docs/handoff/2026-12-19-instagram-api-access.md` (new, uncommitted): this file.
- `.tmp/ig-check.ps1` (new, gitignored): helper for runbook steps 4–6.

## Where to go next

1. **Unblock Meta developer registration together with the owner, from a screenshot.**
   - Start with the developers.facebook.com header: Log In, Get Started or My Apps.
   - If the phone number is linked to another Facebook account, the owner must remove it there or use another number.
   - Once `/apps` shows "Create App", continue with runbook steps 1–3.
2. **Confirm the test account is Business and public, then generate the token** (runbook step 3). Note the generation time.
3. **Have the owner run the checks** from `D:\DEVS\socialith-os-yin-32`:
   - steps 4–5: `.\.tmp\ig-check.ps1`
   - step 6, at least 24 hours after the token was generated: `.\.tmp\ig-check.ps1 -Refresh`
   - Collect only the printed lines.
4. **Spot-check the new App Review conflict, then record the results.**
   - The conflict: a fetch subagent reported that Meta's ["Create a Meta app"](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/create-a-meta-app-with-instagram) page says Instagram "requires successful completion of the App Review process before your app can access live data". The App Review page says review is "Not required" for owned accounts.
   - Spot-check it yourself before writing it into `INSTAGRAM_API.md` §2.3.
   - Record the results in `INSTAGRAM_API.md` (§2.2, §2.3, §2.6, §4) and in YIN-32.
5. **Then continue with items 3–5 of the previous handoff:**
   - step 7 approval, including the bucket choice and drafting the step 7 commands;
   - the API path decision and the PRD §4 wording;
   - push on request, after which the owner opens the PR.

## Before editing

- **The Meta token never goes into a chat, a file, the repository or a log.** The helper script reads it with `Read-Host -AsSecureString`.
- **Graph API version:** v27.0, read on 2026-12-18. Re-check it if more than a few weeks have passed.
- **The owner's execution policy is `RemoteSigned` for CurrentUser,** so `.tmp/ig-check.ps1` runs without bypass flags.
- **Tooling:** use `node`, not `python`, for scripted edits. `docs/INSTAGRAM_API.md` uses CRLF; handoff files use LF.
- **Approvals:** commits, pushes, new dependencies and deletions need the owner's approval. The owner opens PRs.
- **Other checkouts:** `D:\DEVS\socialith-os` (main) is behind origin; pull before using it. `socialith-os-sha1` and `socialith-os-yin-28` are merged checkouts. Remove them only with approval.
