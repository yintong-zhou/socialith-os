# SocialithOS: Instagram API Access

- **Status:** Documented from Meta's official docs on 2026-12-18. The media insights part of section 2.7 was read on 2026-12-23. The test account flow in section 5 has not run yet. YIN-32 stays open until it does.
- **Date:** 2026-12-18
- **Inputs:** [PRD.md](PRD.md) (publishing workflow, Meta constraints), [SECURITY.md](SECURITY.md) (T6, T16, B6), [ARCHITECTURE.md](ARCHITECTURE.md) (B6).
- **Unblocks:** YIN-33 (publishing adapter), YIN-35 (insights).

Each finding carries a status. **Documented** means a Meta page states it; the page is linked and was read on 2026-12-18, unless the row or section gives another date. **Inferred** is our reading of documented facts. **Needs a real account** means only the runbook in section 5 can settle it. Meta's Instagram pages show no "last updated" date, and their examples use Graph API v27.0.

## 1. Proposed path

**Proposed, not accepted:** the pilot uses the **Instagram API with Instagram Login**, with an app owned by the operator.

- Each operator creates their own Meta app in Development mode and adds their own professional accounts as Instagram Testers.
- The App Dashboard issues a 60-day token per account. The desktop app stores it in the OS keychain (T6) and refreshes it before expiry.
- No server, no redirect URI, no app secret in the binary, and no App Review are needed for accounts the operator owns (section 2.3).

Why this path:

- It is the only path with a documented dashboard token and a refresh call that needs no app secret (section 2.4). Every OAuth code exchange needs the app secret, so standard OAuth would need a server (section 2.5).
- No Facebook Page is required.

Risk to track: Meta calls the **Instagram API with Unified Login** "recommended for new integrations" and ships new Instagram API features only there. Unified Login needs a business-portfolio-owned app and a server-side code exchange over HTTPS. Re-evaluate before the hosted edition (YIN-44).

## 2. Findings

### 2.1 API setups and account types

| Finding | Status |
| --- | --- |
| There are three setups: Unified Login (`graph.facebook.com`, Instagram or Facebook login, no Page), Instagram Login (`graph.instagram.com`, no Page) and Facebook Login for Business (`graph.facebook.com`, Page required). | Documented. [Overview](https://developers.facebook.com/documentation/instagram-platform/overview) |
| Only professional accounts (Business or Creator) are supported. Personal accounts are not supported on any setup. | Documented. [Overview](https://developers.facebook.com/documentation/instagram-platform/overview) |
| The Basic Display API was shut down on 2024-12-04. | Documented. [Meta blog](https://developers.facebook.com/blog/post/2024/09/04/update-on-instagram-basic-display-api/) |
| Instagram Login has no ads, tagging or hashtag search. | Documented. [Overview](https://developers.facebook.com/documentation/instagram-platform/overview) |

### 2.2 Permissions for Instagram Login

| Capability | Permissions | Status |
| --- | --- | --- |
| Profile and media | `instagram_business_basic` | Documented |
| Publishing and publishing quota | `instagram_business_basic`, `instagram_business_content_publish` | Documented. [content_publishing_limit](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit) |
| Insights | `instagram_business_basic`, `instagram_business_manage_insights` | Documented. [Insights](https://developers.facebook.com/documentation/instagram-platform/insights) |
| Comments | `instagram_business_manage_comments` | Documented |
| Messages | `instagram_business_manage_messages` | Documented |
| Whether a dashboard token carries the publish and insights permissions | Needs a real account (runbook steps 4 and 5) |

The equivalent Facebook Login permissions are `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`, `instagram_manage_comments` and `instagram_manage_messages`, plus `pages_read_engagement`. The old `business_*` scopes were deprecated on 2025-01-27. Deleting media and liking need separate permissions, added in December 2025 and April 2026 ([changelog](https://developers.facebook.com/docs/instagram-platform/changelog)).

### 2.3 Access levels and App Review

| Finding | Status |
| --- | --- |
| App Review is "Not required" when the app is "only for a business I own or manage" with Instagram Login and Standard Access. | Documented. [App Review](https://developers.facebook.com/documentation/instagram-platform/app-review) |
| Standard Access serves only accounts with a role on the app. Accounts the operator does not own need Advanced Access, App Review and Business Verification. | Documented. [Access levels](https://developers.facebook.com/docs/graph-api/overview/access-levels) |
| In Development mode, "test posts" are visible only to role users. Whether this applies to media published on Instagram is not stated. | **Needs a real account** (runbook step 7). [App modes](https://developers.facebook.com/docs/development/build-and-test/app-modes) |
| Going Live needs a business that has completed Business Verification. | Documented. [App modes](https://developers.facebook.com/docs/development/build-and-test/app-modes) |
| An Instagram Tester account must be public and accepts the invite on Instagram on the web. Most apps allow up to 50 testers. A person can hold a developer or admin role on up to 15 apps without a verified business. | Documented. [App roles](https://developers.facebook.com/docs/development/build-and-test/app-roles) |

### 2.4 Token lifecycle for Instagram Login

| Finding | Status |
| --- | --- |
| A token generated in the App Dashboard is long-lived and valid for 60 days. | Documented. [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started) |
| `GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token` takes only the token. The token must be at least 24 hours old and unexpired, and the user must have granted `instagram_business_basic`. The new token is valid for 60 days. | Documented. [refresh_access_token](https://developers.facebook.com/documentation/instagram-platform/reference/refresh_access_token) |
| The OAuth flow returns a 1-hour token. Exchanging the code, and exchanging for a 60-day token, both need the app secret. Meta says never to call the exchange from an app binary. | Documented. [Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login) |
| Password changes, app removal and revoked permissions invalidate tokens (Graph API error subcodes 458, 460, 463, 467). An Instagram Login specific list is not documented. | Documented for Graph API. [Error handling](https://developers.facebook.com/docs/graph-api/guides/error-handling) |

### 2.5 OAuth in a desktop app

| Finding | Status |
| --- | --- |
| Every code-for-token exchange needs the app secret. PKCE is not documented for Instagram Login or Unified Login. | Documented and not documented, respectively. |
| Redirect URIs must match exactly; Unified Login requires HTTPS. Loopback and custom schemes are not documented. | Documented and not documented, respectively. |
| One shared open-source app cannot run standard OAuth without a server that holds the secret. | Inferred |
| An app per operator is neither documented as a pattern nor prohibited. Platform Terms §6.a forbids soliciting tokens or app secrets, so SocialithOS never collects them. Each operator keeps their own credentials locally. | Inferred. [Platform Terms](https://developers.facebook.com/terms/) |

### 2.6 Publishing

| Finding | Status |
| --- | --- |
| Flow: create a container (`POST /{ig-user-id}/media`), poll `status_code` about once a minute for up to 5 minutes, then `POST /{ig-user-id}/media_publish`. Containers expire after 24 hours. | Documented. [Content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing) |
| "The media must be hosted on a publicly accessible server at the time of the attempt." This applies to every image. | Documented. [Content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing) |
| Resumable upload from a local file is "only for apps that have implemented Facebook Login for Business" and is described for videos. Whether Instagram Login videos can avoid a public URL is unclear. | Documented, with an open question |
| Images: JPEG only, up to 8 MB, aspect ratio 4:5 to 1.91:1. Reels: MOV or MP4, up to 15 minutes and 300 MB. Carousels: up to 20 items. | Documented |
| Stories are documented for Business accounts. No shopping tags, filters or story stickers. Up to 3 collaborators on feed posts, reels and carousels. | Documented |
| There is no scheduling parameter. SocialithOS schedules locally (YIN-34). | Inferred |
| The daily quota is stated as both 100 and 50 posts in a 24-hour window. Read `config.quota_total` and `quota_usage` from `content_publishing_limit` at runtime and never hard-code it. | Documented conflict. **The real value needs a real account** (runbook step 4) |

### 2.7 Insights and rate limits

| Finding | Status |
| --- | --- |
| Instagram Login has had insights since 2025-01-21. `impressions`, `plays` and `video_views` are deprecated; `views` replaces them. | Documented. [Insights](https://developers.facebook.com/documentation/instagram-platform/insights) |
| Below 100 followers, follower and demographic metrics are missing. Stories with fewer than 5 viewers return error 10. Missing data comes back as an empty set, not zero. | Documented |
| Media metrics are kept up to 2 years and account metrics up to 90 days. Story metrics exist for only 24 hours, so YIN-35 must snapshot stories within a day. Data can lag 48 hours. | Documented |
| The call budget per app and account is 4,800 × the account's impressions per 24 hours, reported in `X-Business-Use-Case-Usage`. Low-reach pilot accounts may get small budgets. | Documented, with the budget size inferred. [Rate limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting) |

**Media insights in detail** (read on 2026-12-23 for YIN-35)

| Finding | Status |
| --- | --- |
| `GET /{media-id}/insights?metric=a,b` returns `data`, one object per metric: `name`, `period` (always `lifetime`) and `values: [{ "value": 13 }]`. | Documented. [Media insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights) |
| `reach`, `likes`, `comments`, `saved` and `shares` exist for feed posts and Reels. `follows` exists for feed posts and stories, not for Reels. Items inside a carousel have no insights; the carousel itself does. | Documented for `FEED` and `REELS`. That a carousel counts as `FEED` is inferred. [Media insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights) |
| Asking for one unsupported metric fails the whole request. | **Not documented.** A [developer report](https://developers.facebook.com/community/threads/787474676914367) shows error 100 "does not support the impressions metric for this media product type" and no data. We ask only for the metrics listed for the type. |
| `media_product_type`, the field that tells a Reel from a feed post, is "Available for Instagram API with Facebook Login only". A Reel returns `media_type` `VIDEO`. | Documented. [IG Media](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media), [Content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing) |
| Every recent `VIDEO` is a Reel, so its `follows` value is recorded as not offered. | Inferred |
| `GET /{user-id}/media` lists up to 10,000 recent media without stories. `shortcode` and `media_type` are fields of each media. A page without `paging.next` is the last one. There is no lookup by shortcode. | Documented, except that no lookup was found. [IG User media](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media), [Paging](https://developers.facebook.com/docs/graph-api/results). The largest `limit` and the order of the list are not documented. |
| Meta's sample wraps the `/me` answer in `data: [...]`. The `/me` reference shows no sample, and other nodes are returned flat. | Documented sample, **needs a real account**. The client accepts both. [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started) |
| The token is a required query parameter. An `Authorization` header is documented only for uploads to `rupload.facebook.com`. | Documented. [Media insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights) |
| Errors are `{ "error": { "message", "type", "code", "error_subcode", "fbtrace_id" } }`. 190 and 102 concern the token; 3, 10 and 200 to 299 permissions; 4, 17, 341 and 80002 (Instagram) rate limits. | Documented. [Error handling](https://developers.facebook.com/docs/graph-api/guides/error-handling), [Rate limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting) |

**What the app does with this** (`apps/desktop/src/main/services/instagram-insights.ts`, YIN-35): it reads the open snapshot of posts already recorded in a workspace, matched by shortcode, and stores nothing about other media (section 2.8). It is tested with synthetic fixtures only. **Live ingestion is not verified**, and nothing in the app calls it yet: the token store and the account connection belong to YIN-62.

### 2.8 Policy constraints

| Finding | Status |
| --- | --- |
| Get consent before publishing or acting on someone's behalf (Developer Policies §1.7). Human approval covers this for owned accounts. | Documented. [Developer Policies](https://developers.facebook.com/devpolicy/) |
| A pure "import or back up content" feature needs Meta's permission (§6.2). Keep insights tied to content we publish. | Documented |
| A public privacy policy URL is required. Deleting Platform Data on request is required, through an HTTPS callback or an instructions URL. With an app per operator, the operator supplies these URLs. | Documented, with the per-operator consequence inferred. [Data deletion](https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback) |

## 3. Open decisions for the owner

1. **Media hosting: decided.** Every image must have a public URL when Meta fetches it. [ADR 0004](adr/0004-publish-media-hosting.md) (Accepted) chooses an optional, operator-owned bucket with short-lived presigned URLs, which leaves the loopback boundary (T7) intact. Without a bucket, publishing stays manual.
2. **API path.** Accept Instagram Login for the pilot (section 1), or adopt Unified Login now and accept a server-side component.
3. **PRD wording.** PRD §4 says publishing stays manual until Meta approval. Section 2.3 suggests owned accounts need no App Review. Step 7 of the runbook decides whether that holds in Development mode.

## 4. Unknowns the runbook settles

| Unknown | Runbook step | Needs a publish |
| --- | --- | --- |
| The dashboard token carries the publish permission | 4 | No |
| The real daily quota (`quota_total`) | 4 | No |
| The dashboard token carries the insights permission | 5 | No |
| Refresh works without the app secret | 6, a day later | No |
| Media published from a Development-mode app is publicly visible | 7 | **Yes, with owner approval** |
| Meta fetches from a short-lived presigned URL | 7 | Yes |

## 5. Test account runbook

The owner runs this on their own machine. **The token never goes into a chat, a file, the repository or a log.** Only paste back non-secret output: username, quota numbers and error codes.

### Prerequisites

- An Instagram account set to **Business** (Stories are documented for Business accounts) and **public**.
- A Meta developer account at <https://developers.facebook.com>.

### Steps

1. **Create the app.** In <https://developers.facebook.com/apps>, choose **Create app**, use case **Other**, app type **Business**. A business portfolio is only needed before going Live. Leave the app in Development mode.
2. **Add Instagram.** Select **Set up** on the Instagram product. "API setup with Instagram login" is added.
3. **Add the account and generate a token.** Add the account as an Instagram Tester under **App roles** or the Instagram API setup page. Accept the invite on Instagram on the web; Meta's docs do not give the exact menu path. Then select **Generate token** next to the account and log in.
4. **Check identity and publishing quota** in your own PowerShell window. These calls are read-only:

   ```powershell
   $secure = Read-Host 'Instagram token' -AsSecureString
   $env:IG_TOKEN = [Net.NetworkCredential]::new('', $secure).Password
   function Invoke-IgRead([string]$Path, [string]$Query) {
     try { Invoke-RestMethod "https://graph.instagram.com/v27.0/$Path`?$Query&access_token=$env:IG_TOKEN" }
     catch { ($_.ErrorDetails.Message | ConvertFrom-Json).error | Select-Object code, error_subcode, type, message }
   }
   $me = Invoke-IgRead 'me' 'fields=user_id,username'
   if ($me.data) { $me = $me.data[0] } # Meta's sample wraps the answer; note which shape you get.
   $me
   Invoke-IgRead "$($me.user_id)/content_publishing_limit" 'fields=config,quota_usage' | ConvertTo-Json -Depth 5
   ```

   A quota response confirms `instagram_business_content_publish` and gives the real `quota_total`.
5. **Check insights:**

   ```powershell
   Invoke-IgRead "$($me.user_id)/insights" 'metric=reach&period=day' | ConvertTo-Json -Depth 6
   ```

   A successful response confirms `instagram_business_manage_insights`, even when `data` is empty. Missing data is not zero.

   To check the app's own client against one of your posts, run its smoke test from the repository root. It only reads, and it prints no token, username or metric:

   ```powershell
   $env:SOCIALITH_TEST_INSTAGRAM_TOKEN = $env:IG_TOKEN
   $env:SOCIALITH_TEST_INSTAGRAM_SHORTCODE = '<code from the post address>'
   pnpm --filter @socialith/desktop exec vitest run src/main/services/instagram-insights.smoke.test.ts
   ```

   Then run `Remove-Item Env:IG_TOKEN, Env:SOCIALITH_TEST_INSTAGRAM_TOKEN`.
6. **Refresh, at least 24 hours later.** Set `$env:IG_TOKEN` again as in step 4. The call returns a new token, so print only its lifetime:

   ```powershell
   (Invoke-RestMethod "https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=$env:IG_TOKEN").expires_in
   ```

7. **Publish one test post. This needs explicit owner approval before it runs.** It publishes to a real account. Use one synthetic JPEG behind a presigned URL from a private bucket, as in ADR 0004. Create the container, poll `status_code`, publish, then open the post in a logged-out browser to check its visibility. Delete the bucket object and reload the post while logged out to confirm it still shows. Delete the post by hand in Instagram: deleting through the API needs a separate permission.

Record the results in this document and in YIN-32, then close the issue.
