# ADR 0004: Publish-time media hosting in operator-owned object storage

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decided by:** project owner
- **Linear:** YIN-32 (Validate Meta API permissions and OAuth), YIN-33 (Implement publishing adapter)

## Context

Instagram does not accept file uploads for images. The [content publishing docs](https://developers.facebook.com/documentation/instagram-platform/content-publishing) say "the media must be hosted on a publicly accessible server at the time of the attempt". Meta fetches the file from that URL. This applies to every image on every API setup. Uploading from a local file is documented only for videos, and only for apps using Facebook Login for Business ([INSTAGRAM_API.md](../INSTAGRAM_API.md) §2.6). The pilot proposes Instagram Login (§1 of the same doc).

The constraints:

- Local-first storage and optional cloud infrastructure are product invariants (`AGENTS.md`). Assets live in local workspace folders ([DATABASE.md](../DATABASE.md)).
- Local services bind to loopback (SECURITY T7, ARCHITECTURE B4). Nothing on the machine may be reachable from the internet.
- Only approved content is published. The publish job re-checks the approval and the version hash (SECURITY T8, T15).
- Secrets live in the OS keychain and never reach the renderer, logs, prompts or MCP responses (SECURITY T6).
- Platform Terms §3.d require deleting Platform Data once it is no longer needed.
- PRD §8 lists media hosting as open.

## Decision

1. **Assets stay local.** The only file that leaves the machine is the exact approved version, uploaded by the publish job. The upload happens after the approval and hash re-check, never from a draft. No MCP tool, agent or renderer action can trigger it.
2. **Storage is a private bucket the operator owns, reached through the S3-compatible API.** The operator chooses the provider and configures the endpoint, bucket and credentials. Any provider that supports S3 presigned URLs works. The bucket allows no public listing or public reads.
3. **Meta gets a presigned GET URL.** The object key is random: no workspace, account or content name appears in it. The URL is valid for **at most 1 hour**. Meta asks apps to poll container status about once a minute for up to 5 minutes, so one hour covers that polling with a margin for video processing. If the job runs longer, it uploads again and creates a new container. Containers expire after 24 hours anyway.
4. **The object is deleted as soon as the outcome is known:** publication confirmed, container error, or job abandoned. A bucket lifecycle rule that expires objects after 1 day is the backstop. The publish job is responsible for deletion. The lifecycle rule only catches failures.
5. **Store the object key, never the URL.** A presigned URL works like a bearer credential. It is created in main at the moment of use and never written to the job table, logs, prompts, MCP responses or the renderer. The storage credentials go in the OS keychain. This is the first concrete secret store for T6.
6. **The bucket is optional.** Without one, publishing stays manual: the app exports the approved file and the operator posts it in Instagram. This keeps cloud infrastructure optional.
7. **Files are prepared before approval.** Rendering or export converts images to JPEG within Meta's limits: at most 8 MB, aspect ratio 4:5 to 1.91:1. Embedded metadata such as location is stripped. The approval hash therefore covers the exact bytes that are uploaded (T15).

## Rationale

- **The local listener stays closed.** Meta fetches from the operator's storage, not from the machine, so T7 is unaffected.
- **Exposure is short and minimal.** Only content that is about to become public leaves the machine, for about an hour, behind an unguessable URL.
- **No SocialithOS server.** The operator owns the storage account, its data and its costs, as with their Meta app ([INSTAGRAM_API.md](../INSTAGRAM_API.md) §1).
- **The provider stays open.** The S3-compatible API and presigned URLs are widely supported, so this adds no single vendor.
- **It fits a later hosted edition.** A hosted relay can take the same place in the publish job when B8 exists (YIN-44).

## Alternatives considered

| Option | For | Against |
| --- | --- | --- |
| **Operator-owned bucket with presigned URLs** (chosen) | No local exposure, no project server, short-lived and deletable. | The operator must set up a storage account. One more credential to protect. |
| Tunnel to a local server (ngrok, cloudflared) | No storage account. | Exposes the machine to the internet and breaks the loopback boundary (T7, B4). Rejected. |
| Public image host | Simple. | Third-party terms, no deletion guarantee, and the content stays public without a time limit. Rejected. |
| SocialithOS-hosted relay | Nothing to set up for the operator. | Needs a project server and makes the cloud mandatory. B8 is not built. Deferred to the hosted edition. |
| Resumable upload (rupload) | Uploads from a local file. | Only for Facebook Login for Business, and documented only for video. It does not cover images. |
| Manual publishing only | No storage and no credentials. | No API loop. Kept as the fallback when no bucket is configured. |

## Trade-offs accepted

| Area | Cost | Mitigation |
| --- | --- | --- |
| Setup | The operator creates a bucket, a lifecycle rule and scoped credentials. | A setup guide in YIN-33. Without a bucket the app falls back to manual publishing. |
| Credential | A stolen storage key gives access to the bucket. | Credentials scoped to that one bucket, stored in the keychain, never exposed to the renderer or agents (T6). |
| Leaked URL | Anyone holding the URL can download the file until it expires or is deleted. | Lifetime of 1 hour or less, deletion on outcome. The content is about to become public anyway. |
| Leftover objects | A crash can leave a file in the bucket. | Bucket lifecycle rule of 1 day. |
| Cost | Storage and transfer are billed by the operator's provider. | Pilot volume is small. Not measured. |

## Not verified

- Whether Meta's fetcher accepts long presigned query strings, and how it handles redirects. Runbook step 7 must use a presigned URL to test this.
- Whether the object must carry `Content-Type: image/jpeg`.
- Whether a published post still shows after its source object is deleted. This is inferred, not documented. Runbook step 7 deletes the object and reloads the post while logged out.
- Whether video can be published on Instagram Login without a public URL.

## Consequences

- **SECURITY:** T21 covers a leaked presigned URL, a leftover object and a stolen storage credential.
- **ARCHITECTURE:** boundary B9 covers main to operator storage.
- **PRD §8:** media hosting is no longer an open question. The bucket stays optional.
- **YIN-33:** implements upload, presigning, deletion and the manual fallback. The choice between `node:crypto` SigV4 signing and an AWS SDK package is made there. A new dependency needs owner approval.
- **YIN-48:** renderers produce, or are converted to, JPEG within Meta's limits.

## Revisit if

- Meta documents direct upload for images on the chosen API setup;
- Meta rejects presigned URLs in runbook step 7;
- the hosted edition (YIN-44) adds a relay;
- operators find bucket setup too heavy during the pilot (YIN-39).
