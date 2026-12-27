# ADR 0010: Reel voice-over with ElevenLabs

- **Status:** Accepted by the project owner on 2026-12-26. The account, the key, the plan and every paid request still need their own approval.
- **Date:** 2026-12-26
- **Linear:** [YIN-81](https://linear.app/yintong/issue/YIN-81), step 3
- **Related:** [ADR 0006](0006-user-provided-api-providers.md) (paid API rules), [ADR 0008](0008-app-styled-confirmation-window.md) (confirmation), [ADR 0009](0009-reel-animation-engine.md) (Reel engine), [SECURITY](../SECURITY.md) T6 and T19.

## Context

Reels are silent. YIN-81 asks for an ElevenLabs voice. It costs money and the script leaves the computer, so it needs the owner's approval.

Two things in the app do not fit a voice yet:

- The script is a list of lines, not linked to the scenes.
- Every scene lasts 3 seconds. A real AI script of 95 words (503 characters), read by a local Windows voice, lasted **40.8 seconds**. Its video lasts 12.

FFmpeg can add the voice to the finished MP4 without encoding the video again. This was tried with the same local voice.

### Directly or through OpenRouter

[ADR 0006](0006-user-provided-api-providers.md) prefers OpenRouter, to avoid one key and one adapter per provider. OpenRouter does offer the ElevenLabs voices, so a direct connection needs a reason. Pages read on 2026-12-26:

| | ElevenLabs directly | Through OpenRouter |
| --- | --- | --- |
| **Commercial use of the audio** | **Included in every paid plan** | **Not stated** |
| Fixed cost | A plan from 6 USD a month | None. 5.5% when buying credits by card, 0.80 USD minimum |
| List price of Eleven v4 | 0.08 USD per 1,000 characters | The same |
| Key, storage, client | New | Already in the app |
| Text and audio kept by ElevenLabs | Yes, and used for training unless the user opts out. Zero retention only for Enterprise | OpenRouter lists these models as zero retention |
| Who receives the text | ElevenLabs | OpenRouter and ElevenLabs |

The first row decides. Pilot accounts are run to grow and earn, so a voice that may not be used commercially is of no use to them. The [ElevenLabs terms](https://elevenlabs.io/terms-of-use-eu) allow commercial use to users with "a paid subscription plan". [OpenRouter's terms](https://openrouter.ai/terms) leave it to the user to check the terms of each model. Neither says what applies to someone who only pays OpenRouter credits.

## Decision

**Offer an optional ElevenLabs voice for Reels, called directly with the operator's own key and paid plan.** Reels stay silent unless the operator asks for a voice.

### Key and requests

- The rules of ADR 0006 apply: main only, native `fetch`, no SDK, one fixed host, no redirect, errors reduced to statuses, set-only key channel.
- The key has its own encrypted file, made with the existing `createSecretStore`. The setup screen advises a key limited to text to speech and to reading the voices, with a credit limit. The voice list has a permission of its own, `voices_read` (corrected on 2026-12-26: the first text named only text to speech).
- The first version uses one model, `eleven_v4`, and voices that already exist in the account. No voice cloning.

### Cost and approval

- Before every voice, the confirmation of ADR 0008 shows the full text that leaves the computer, the voice, the number of characters and the cost at list price, marked as an estimate. A plan pays with credits, and some voices cost more.
- The confirmation also says that commercial use needs a paid plan. The app cannot check the plan with a key limited in this way.
- One confirmation covers one request. The app never retries by itself, because a request that timed out may still be billed.
- After the run, the app shows the `character-cost` that ElevenLabs returns, without turning it into money. If it is missing, the app says "cost unavailable".

### Timing

- The AI writes the spoken text **for each scene**, and the operator can edit it.
- Each scene lasts as long as its piece of the audio, and at least 3 seconds. A shorter piece is filled with silence, so the picture and the voice stay together. One request to `/v1/text-to-speech/{voice_id}/with-timestamps` covers the whole Reel. A scene ends when the next one starts to speak, so the pause stays with it and no word is cut. The last scene keeps 0.4 seconds of silence.
- `eleven_v4` returns timings (checked on 2026-12-27, see below), so the planned fallback with one request per scene is dropped. A recording without timings is kept and cannot go into a Reel.
- If the timings do not match the text, the app keeps the audio, which is already paid for, and says that it could not time the scenes. It does not guess.
- Spoken text should be about 10 to 12 words per scene. At the speed measured above that is about 5 seconds per scene and 20 seconds for four scenes, inside the current rule of 15 to 45 seconds. ElevenLabs may read faster or slower.

### Audio file

- The audio is saved in the workspace with its text, model, voice and the fact that it is synthetic. Drawing the Reel again with another template does not pay again. Changing the text or the voice does.
- Once the request is sent, nothing stops it: it is charged anyway, so the app waits for the audio and saves it.
- FFmpeg would decode a file that comes from the network, which it does not do today. Main first checks its size and signature. FFmpeg then reads it with a forced format and access to local files only.

## Consequences

- No new dependency. One more key for the operator to create, and a monthly plan to pay.
- The spoken text stays in the ElevenLabs history. Most of it is about to be published anyway, but the setup screen tells the operator how to opt out of training: "Terms and privacy", "Data use", "Improve the models for everyone".
- Each user brings their own key and account. A hosted edition with a shared key would need an agreement with ElevenLabs. The app names ElevenLabs in plain text and uses no logo.
- Recordings are assets of type `audio/mpeg` with a new `voice` column, which is a migration. They stay out of the library, the drafts and MCP.
- Longer Reels take longer to draw. The slowest Reel of 45 seconds, over a detailed background, took 91 seconds on the owner's computer. The limit is 135, so a voice may last at most 45 seconds.
- Publishing must be able to say that the voice is synthetic. Instagram's API has an optional [`is_ai_generated`](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media) field. Meta says that content without a needed label [can lose reach](https://about.fb.com/news/2024/04/metas-approach-to-labeling-ai-generated-content-and-manipulated-media/).
- When this ADR is accepted: update T6 and T19 in SECURITY.md, and AGENT_RUNTIME.md with the feature.

The timing, the audio file and the FFmpeg step can be built and tested with a synthetic file, before any account or cost.

## Checked with a real key

On 2026-12-27 the owner made two recordings in the app, each with two scenes in Italian. The first has 39 plain characters. The second has 120, with accents, apostrophes and a digit.

- `eleven_v4` returned one start and one end for each character. They match the text that was sent, digit included, and the app cut the scenes from them both times.
- `character-cost` was `31` and `96`. It is a whole number and not a count of characters: both fit 0.8 for each character. The app keeps showing it as it comes.
- Eleven words took about 4 seconds, a little faster than the local voice measured above. Four scenes of that length last about 16 seconds, close to the lower end of the 15 to 45 rule.
- The owner listened to them and finds that the Italian sounds good. This covers one voice, "Harry - Fierce Warrior", and two short texts. The documentation names no default Italian voice, so another voice needs its own listening.

## Not verified

- Timings of a text with symbols or emoji, and of a full-length script. If they do not match the text, the app says so.
- Whether timings cost more than plain audio. The [endpoint page](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps) does not say, and nothing in the two costs suggests it.
- Whether Meta wants a label on a generic narrator voice: its help pages could not be read. The [EU AI Act, article 50](https://artificialintelligenceact.eu/article/50/), asks publishers to disclose deep fakes. We read a generic narrator as outside that rule, which is not legal advice.

The first two need a few more short requests, each with the owner's approval. The free plan is enough for such checks (corrected on 2026-12-27: the first text asked for a paid one). It gives 10,000 characters a month through the API, without the Voice Library voices and without a commercial license, so publishing still needs a paid plan.

## Alternatives

- **ElevenLabs through OpenRouter.** The simplest to build and with no subscription: [one endpoint](https://openrouter.ai/docs/guides/overview/multimodal/tts.md), the key we have, documented word timings. **Switch to it if ElevenLabs or OpenRouter confirms in writing that audio paid only with OpenRouter credits can be used commercially.** Linking a paid ElevenLabs key to the OpenRouter account does not solve it: the [API terms](https://elevenlabs.io/elevenapi-terms), section 2.1, forbid sharing credentials "outside your organization" and allow keys "only in environments you control".
- **The owner's own voice, imported as an audio file.** Free, no rights to clear and no AI label. The FFmpeg work is the same, but finding where each scene ends needs another method. It is a new feature outside YIN-81, and a good next step if the owner likes the idea.
- **A voice on the computer.** Free and private. [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) (Apache-2.0, 327 MB) grades its two Italian voices C. [Piper](https://github.com/OHF-Voice/piper1-gpl) is GPL-3.0 and another program to ship. The right to publish the Windows voices was not checked.
- **Stay silent.** Costs nothing. The operator can add a voice or music in the Instagram app.
