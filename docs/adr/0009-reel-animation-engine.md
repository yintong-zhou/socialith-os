# ADR 0009: Reel animation engine

- **Status:** Accepted by the project owner on 2026-12-26
- **Date:** 2026-12-26
- **Linear:** [YIN-81](https://linear.app/yintong/issue/YIN-81), step 2

## Context

A Reel is drawn by the app: main fills an HTML template with validated text, takes one screenshot per frame in a sandboxed, offline Chromium, and FFmpeg encodes the frames. Only the progress bar moves. We want moving text and shapes.

YIN-81 asks whether HyperFrames (HTML video, Apache-2.0) can do this, and the owner asked to look at Remotion too. AI runs in the app have no shell and return only JSON. Text from the AI is untrusted, so the app builds the page and the AI never writes HTML or script.

## What was measured

A spike in the git-ignored `.tmp/` folder drew the same Reel in each engine: same texts, same CSS animation, 4 scenes, 12 seconds, 288 frames, one run at a time on the owner's computer. HyperFrames was version 0.10.75.

| | App engine + CSS animation | HyperFrames runtime in the app's browser | HyperFrames producer |
| --- | --- | --- | --- |
| Drawing + encoding | 14.5 s + 1.9 s | 14.5 s + 2.0 s | 9.1 s in total, with 5 browsers |
| Added to the app | Nothing | One 0.9 MB script | 117 MB, 91 packages |
| Works offline | Yes | Yes | Yes, with its own bundled fonts |
| Browser rules | Unchanged | Unchanged, same CSP | Sandbox on, site isolation off, local HTTP server |
| Result | Reference | Same picture (SSIM 0.998) | Same animation, but Georgia and Arial replaced by EB Garamond and Inter |

The issue asked three questions:

1. **How does a run that returns only JSON produce a composition?** The app writes it from the JSON, as it does today. The HyperFrames agent skills do not help here: they assume an agent that writes files and runs commands.
2. **Does it run in the offline sandboxed browser?** Yes, the runtime does, even with the current CSP that forbids scripts in the page.
3. **How is telemetry turned off?** `HYPERFRAMES_NO_TELEMETRY=1` or `DO_NOT_TRACK=1`. The usage data code is in the CLI and in Studio. The producer library contacted no analytics host in the spike, but by default it asks Google Fonts for the fonts of the page.

Not tested: the producer inside Electron's main process or a packaged app, macOS and Linux, compositions with video clips or audio.

## Decision

**Animate our own templates with CSS, in the engine we already have. Add neither HyperFrames nor Remotion now.**

- Each template gets CSS `@keyframes`. For every frame, main pauses the page's animations and sets their time with the standard `document.getAnimations()`. No script is added to the page and the CSP does not change.
- The layout check runs on the settled frame, because an element that is still moving reports a moved box.
- The AI keeps returning text only.

For fixed scenes of text, HyperFrames gives the same picture for the same time. What it adds is useful for richer films: video clips on a timeline, several audio tracks, transitions between compositions, an editor. We have none of these yet.

**Look at HyperFrames again** when a Reel must mix video clips, or needs several audio tracks. One voice track (YIN-81 step 3) does not count: FFmpeg can add it.

## Consequences

- No new dependency, license, download or network rule.
- We write and maintain the animations. Effects that CSS cannot express are out of reach.
- On a plain template the animation adds no drawing time. The PNG frames used before did: over a detailed background image, a 12-second Reel without animation took 99 seconds in the app. Frames are now JPEG at quality 95, and the same Reel, animated, takes about 20 seconds. A plain one takes about 12.
- JPEG frames need an explicit conversion to BT.709, which main asks FFmpeg for. Before, the MP4 had no color tags and players could show it slightly darker.
- If drawing becomes slow again, the scenes can be drawn in parallel pages of the same browser: 3.9 s instead of 14.5 s in the spike. Those frames were not byte-identical and the cause was not investigated.
- A future voice track needs scenes as long as their audio, instead of the fixed 3 seconds.
- `AGENTS.md` (Stack, "Rendering") and [ADR 0001](0001-electron-desktop-shell.md) named Remotion or HyperFrames. Both now point here.

## Alternatives

- **HyperFrames producer.** The fastest, because it draws in 5 browsers. Rejected for now:
  - It has 91 packages for a picture we can already draw.
  - It ships files under licenses that [LICENSING.md](../LICENSING.md) section 6 puts under "ask first": GSAP 3.15.0 (Webflow's own "no charge" license, not open source) and the image library behind `sharp` (LGPL-3.0-or-later).
  - It is version 0.x with 100 releases in the last five weeks, so we would have to follow it closely.
- **HyperFrames runtime only.** Safe and small, but it seeks the same CSS animations we can seek with one line.
- **Remotion.** Not run: the license decides first.
  - It is source-available, not open source. It is free for individuals, non-profits and companies up to 3 people. Others need a paid license.
  - The [terms in force](https://www.remotion.dev/docs/terms-4-0) (version 4) do not mention desktop apps. The [terms for version 5](https://www.remotion.dev/docs/terms), published but not in force yet, allow Remotion inside a distributed desktop app only if the end user "must not have direct access to edit" its code, and the normal license duties still apply to that app.
  - The same terms say that an end user "able to view or modify" the Remotion codebase "must hold their own license". SocialithOS is AGPL and gives everyone its source, so its users and contributors could each need one. This is our reading, not legal advice.
  - A hosted edition run by more than 3 people would pay per render: 0.01 USD each, at least 100 USD a month.
  - It draws React components, so our HTML templates would have to be rewritten.
- **Either tool outside the app.** Nothing prevents the owner from making a video with HyperFrames or Remotion on their own, under those licenses, and importing the MP4 in Content Studio.
