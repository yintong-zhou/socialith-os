# ADR 0011: AI images with the Codex image tool

- **Status:** Accepted by the project owner on 2027-01-01.
- **Date:** 2027-01-01
- **Linear:** [YIN-76](https://linear.app/yintong/issue/YIN-76)
- **Related:** [ADR 0003](0003-local-agent-integration.md) (Codex App Server), [ADR 0004](0004-publish-media-hosting.md) (files for publishing), [ADR 0006](0006-user-provided-api-providers.md) (paid API rules), [SECURITY](../SECURITY.md) T10 and T19, [DATABASE](../DATABASE.md).

## Context

Content Studio can use only images that the operator imports. YIN-76 asks for images made with AI, and for changes to an existing one, without a paid API.

The Codex CLI has an image tool, `image_generation`. It works on the ChatGPT plan, and it is on by default. Until now the adapter did not know about it, so a text turn could have made an image. Since this issue every text turn has it off, and a profile that reports it on is refused.

Three real requests and the protocol schema of CLI 0.180.0 say:

- The image comes back as base64 in an `imageGeneration` item, in one line of about 4 MB. It was a PNG of 1122 x 1402 pixels and 3 MB, after about 30 seconds.
- Codex also saves a copy in its profile, under `generated_images/<thread>/`.
- An image sent as a data URL can be changed. Only the requested part changed.
- The tool has no size setting. The proportions are asked for in the prompt.
- With the tool off, the model still answered that it had made an image.
- The tool also accepts paths of local files as references. The item then lists them in `inputImages`.

Two more real requests through the finished app, one new image and one change, gave the same size and time. The stored files kept the C2PA record, and no copy was left in the Codex profile.

Claude Code makes no images. OpenRouter does, as a paid API.

## Decision

**Turn on the Codex image tool only in turns made for it from Content Studio. Every other turn keeps it off.**

### The turn

- An image turn starts Codex with `--enable image_generation` and every other tool still disabled. The configuration check then requires exactly that: the image tool on, all the others off. It gets no MCP tools and no web search.
- Only the image item counts. The text of the model is ignored, also when it says that the image is ready.
- A result that used a local file is refused, and the turn stops. The app sends images as data, so it never needs one.
- The longest line of the protocol is raised for this turn alone, to fit an image of 16 MiB.
- When the turn ends, also after a cancel, the app removes the copies in the folder of its thread. It builds the path itself and ignores the one that Codex reports. Anything unexpected in the folder stays.
- A reached plan limit is reported as such. There is no retry and no change to a paid provider.

### What is sent

The text that the operator wrote, the format of the post and, for a change, the chosen image as a smaller JPEG without metadata. The caption and the planned post can fill the text, in the page and without AI, so the operator always sees and edits what leaves the computer.

### The result

- Main treats the bytes like an imported file: it checks size, signature and dimensions, and stores them without decoding. A later change of the same image decodes it, within the limits of SECURITY T19.
- It is always a new asset. The original of a change is never touched, and the draft gets the image only when the operator adds it.
- **The PNG is kept as it is.** It carries a signed C2PA record that names OpenAI and the source type `trainedAlgorithmicMedia`, and encoding it again would remove it. The publishing API takes only JPEG, so a PNG, made with AI or imported, needs a JPEG copy before the approval, which has to cover the exact bytes that are uploaded ([ADR 0004](0004-publish-media-hosting.md), decision 7). Nothing makes that copy yet: it belongs to YIN-33. The copy loses the record in the file, and the one in the database stays.
- `assets.ai_image` records the model, the text, the source image and whether an imported image is behind it. It is a new column, so a migration. The export manifest repeats it.

### Use as a background

- An AI image can be the background of a Reel or carousel. A rendered slide still cannot.
- "Made with AI, without an imported image" is a new rights declaration. Main accepts it only when it is true. A changed copy of an imported photo needs the rights of that photo, also after several changes.
- The record of the background says that it was made with AI, whatever the operator declares about its rights. It follows the slides to the review and to the export.

### Labelling

The app asks the operator to check Instagram's current rules on labelling AI content: next to the result, next to the attached media, and in the review. It does not state the rules, because they change.

## Consequences

- No new dependency, key or cost. Images use the plan limits of the operator.
- Only Codex can do it. With another provider selected, the panel says so.
- **Residual risk.** The app sees that Codex read a local image only after it was sent to OpenAI. The text of the operator, or writing inside the image to change, would have to lead the model to name the path. The prompt forbids it, and the turn has no tool to look for files.
- An image exported and then imported into another workspace loses its record there. The mark inside the file stays.
- The image tool and its item are part of the Codex protocol, which can change with a new CLI. If they do, the turn fails or returns no image. It does not fall back to anything.

## Alternatives

- **Keep the tool on for every turn.** Rejected: a text turn could use the plan for an image that nobody asked for.
- **A paid image API through OpenRouter.** Out of scope for YIN-76, and it would cost money for each image.
- **Convert the result to JPEG.** Rejected for now: it removes the C2PA record and some quality, and decodes every result in main only to store it.
