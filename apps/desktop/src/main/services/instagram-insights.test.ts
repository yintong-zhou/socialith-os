// YIN-35. Every payload here is synthetic and built from Meta's documentation. fetch is mocked; no request leaves the machine.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { METRICS, type MetricValues } from '../../shared/publications'
import { openStore, type Store } from '../storage/store'
import { createDraft, ensureWorkspace } from './drafts'
import { decideEditorialReview, submitEditorialReview } from './editorial'
import { ingestInsights, instagramClient } from './instagram-insights'
import { listPublications, recordPublication, saveMetricSnapshot, setPublicationAccount } from './publications'
import { importStudioAsset } from './studio-media'
import { listWorkspaces, saveAccount } from './workspaces'

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64')
const TOKEN = 'IGAAsyntheticSecretToken0123456789'
const HOUR = 3_600_000
const approvedAt = Date.parse('2027-01-19T08:30:00Z')
const publishedAt = Date.parse('2027-01-19T10:00:00Z')
const after = (hours: number) => publishedAt + hours * HOUR
const utc = (at: number) => ({ local: new Date(at).toISOString().slice(0, 16), timeZone: 'UTC' })

let directory: string
let store: Store

beforeEach(() => {
  vi.useFakeTimers({ now: approvedAt, toFake: ['Date'] })
  directory = mkdtempSync(join(tmpdir(), 'socialith-insights-'))
  store = openStore(join(directory, 'store'), join(import.meta.dirname, '../../../drizzle'))
})

afterEach(() => {
  vi.useRealTimers()
  if (store.client.isOpen) store.close()
  rmSync(directory, { recursive: true, force: true })
})

function addAccount(workspaceId: string, handle: string): string {
  saveAccount(store, workspaceId, null, { platform: 'instagram', handle, focus: '' })
  return listWorkspaces(store).find(({ id }) => id === workspaceId)!.accounts.find((account) => account.handle === handle)!.id
}

/** Records an approved post published at `publishedAt`. The caption only tells the drafts apart. */
async function addPost(workspaceId: string, shortcode: string, accountId?: string): Promise<string> {
  vi.setSystemTime(approvedAt)
  const path = join(directory, 'fixture.png')
  writeFileSync(path, pixel)
  const asset = await importStudioAsset(store, workspaceId, path)
  const draft = createDraft(store, workspaceId, { format: 'image', assetIds: [asset.id], caption: `Synthetic ${shortcode}` })
  const ref = { draftId: draft.id, versionId: draft.version.id }
  // A post can be recorded without its account, but not approved without one while the workspace has any.
  const target = accountId ?? listWorkspaces(store).find(({ id }) => id === workspaceId)!.accounts[0]?.id ?? null
  const reviewId = (await submitEditorialReview(store, workspaceId, ref, null, target)).entry.review!.id
  await decideEditorialReview(store, workspaceId, { ...ref, reviewId }, 'approved', async () => true)
  const input = { reviewId, permalink: `https://www.instagram.com/p/${shortcode}/`, publishedAt: utc(publishedAt), boosted: false, accountId }
  const id = recordPublication(store, workspaceId, input, after(1)).publications.find((post) => post.permalink.includes(shortcode))!.id
  vi.setSystemTime(after(24))
  return id
}

async function setup() {
  const { id: workspaceId } = ensureWorkspace(store, 'Insights test workspace')
  const accountId = addAccount(workspaceId, 'synthetic.account')
  return { workspaceId, accountId, id: await addPost(workspaceId, 'Synthetic01', accountId) }
}

const snapshots = (workspaceId: string, id: string) => listPublications(store, workspaceId).publications.find((post) => post.id === id)!.snapshots
const manual = (publicationId: string) => ({
  publicationId, window: 'h24' as const, readAt: utc(after(24)), note: '',
  metrics: Object.fromEntries(METRICS.map((metric) => [metric, { quality: 'actual', value: 9 }])) as MetricValues
})

const insight = (name: string, value: unknown) => ({ name, period: 'lifetime', values: [{ value }], title: name, description: '', id: `1/insights/${name}/lifetime` })
const allInsights = { reach: 120, likes: 7, comments: 0, saved: 2, shares: 1, follows: 3 }
const insights = (values: Record<string, unknown>) => ({ data: Object.entries(values).map(([name, value]) => insight(name, value)) })
const media = (shortcode = 'Synthetic01', media_type = 'IMAGE', id = '1789') => ({ id, shortcode, media_type })
const apiError = (code: number) => ({ error: { message: `Rejected ${TOKEN}`, type: 'OAuthException', code, fbtrace_id: 'synthetic' } })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

type Reply = (url: URL) => Response | Promise<Response>
/** Answers the three endpoints, and records the requested addresses. */
function graph(replies: { me?: Reply; media?: Reply; insights?: Reply } = {}) {
  const urls: URL[] = []
  const fetchFn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    urls.push(url)
    if (url.pathname.endsWith('/insights')) return (replies.insights ?? (() => json(insights(allInsights))))(url)
    if (url.pathname.endsWith('/media')) return (replies.media ?? (() => json({ data: [media()] })))(url)
    return (replies.me ?? (() => json({ data: [{ user_id: '1784', username: 'Synthetic.Account' }] })))(url)
  })
  return { fetch: fetchFn, urls }
}

describe('what a reading stores', () => {
  it('stores the API values with their quality and the exact time, and keeps a real zero', async () => {
    const { workspaceId, accountId, id } = await setup()
    const readAt = after(24) + 12_345
    const api = graph({ insights: () => { vi.setSystemTime(readAt); return json(insights(allInsights)) } })
    expect(await ingestInsights(store, workspaceId, accountId, TOKEN, api)).toEqual([{ publicationId: id, outcome: 'saved' }])
    expect(snapshots(workspaceId, id)).toMatchObject({
      h24: [{
        readAt, source: 'api', note: '', metrics: {
          reach: { quality: 'estimated', value: 120 }, likes: { quality: 'actual', value: 7 }, comments: { quality: 'actual', value: 0 },
          saves: { quality: 'actual', value: 2 }, shares: { quality: 'actual', value: 1 }, follows: { quality: 'estimated', value: 3 }
        }
      }], h72: [], d7: []
    })
    expect(api.urls.map(({ origin, pathname }) => origin + pathname)).toEqual([
      'https://graph.instagram.com/v27.0/me', 'https://graph.instagram.com/v27.0/1784/media', 'https://graph.instagram.com/v27.0/1789/insights'
    ])
    expect(api.urls[2]!.searchParams.get('metric')).toBe('reach,likes,comments,saved,shares,follows')
    expect(api.fetch.mock.calls.every(([, init]) => init?.redirect === 'error' && (init.method ?? 'GET') === 'GET')).toBe(true)
  })

  it('records an absent metric as missing, never as zero', async () => {
    const { workspaceId, accountId, id } = await setup()
    await ingestInsights(store, workspaceId, accountId, TOKEN, graph({
      media: () => json({ data: [media('Synthetic01', 'CAROUSEL_ALBUM')] }), insights: () => json(insights({ reach: 5, likes: 0 }))
    }))
    const missing = { quality: 'missing', reason: 'notShownYet' }
    expect(snapshots(workspaceId, id).h24[0]!.metrics).toEqual({
      reach: { quality: 'estimated', value: 5 }, likes: { quality: 'actual', value: 0 }, comments: missing, saves: missing, shares: missing, follows: missing
    })
  })

  it.each(['IMAGE', 'VIDEO'])('leaves the window open when Meta has no data yet for %s, so a later run can fill it', async (type) => {
    const { workspaceId, accountId, id } = await setup()
    const run = (body: unknown) => ingestInsights(store, workspaceId, accountId, TOKEN, graph({
      media: () => json({ data: [media('Synthetic01', type)] }), insights: () => json(body)
    }))
    expect(await run({ data: [] })).toEqual([{ publicationId: id, outcome: 'noData' }])
    expect(snapshots(workspaceId, id).h24).toEqual([])
    expect(await run(insights({ reach: 5 }))).toEqual([{ publicationId: id, outcome: 'saved' }])
  })

  it('does not ask for follows on a Reel and records it as not offered', async () => {
    const { workspaceId, accountId, id } = await setup()
    const reel = graph({ media: () => json({ data: [media('Synthetic01', 'VIDEO')] }), insights: () => json(insights({ reach: 120, likes: 7 })) })
    await ingestInsights(store, workspaceId, accountId, TOKEN, reel)
    expect(reel.urls[2]!.searchParams.get('metric')).toBe('reach,likes,comments,saved,shares')
    expect(snapshots(workspaceId, id).h24[0]!.metrics).toMatchObject({ likes: { value: 7 }, follows: { quality: 'missing', reason: 'notOffered' } })
  })
})

describe('what may be written', () => {
  it('writes nothing when the token belongs to another account', async () => {
    const { workspaceId, accountId, id } = await setup()
    const api = graph({ me: () => json({ user_id: '1784', username: 'someone.else' }) })
    expect(await ingestInsights(store, workspaceId, accountId, TOKEN, api)).toEqual([{ publicationId: id, outcome: 'accountMismatch' }])
    expect(api.urls).toHaveLength(1)
    expect(snapshots(workspaceId, id).h24).toEqual([])
  })

  it('leaves out posts without an account, of another account and of another workspace', async () => {
    const { workspaceId, accountId, id } = await setup()
    const unlinked = await addPost(workspaceId, 'Synthetic02')
    const sibling = await addPost(workspaceId, 'Synthetic03', addAccount(workspaceId, 'second.account'))
    const { id: other } = ensureWorkspace(store, 'Other workspace')
    const otherAccount = addAccount(other, 'synthetic.account')
    const foreign = await addPost(other, 'Synthetic01', otherAccount)
    const api = graph({ media: () => json({ data: [media(), media('Synthetic02', 'IMAGE', '2'), media('Synthetic03', 'IMAGE', '3'), media('NeverRecorded', 'IMAGE', '4')] }) })

    const results = await ingestInsights(store, workspaceId, accountId, TOKEN, api)
    expect(new Map(results.map(({ publicationId, outcome }) => [publicationId, outcome]))).toEqual(new Map([
      [id, 'saved'], [unlinked, 'notLinked'], [sibling, 'notLinked']
    ]))
    expect(api.urls.filter(({ pathname }) => pathname.endsWith('/insights'))).toHaveLength(1)
    expect(listPublications(store, workspaceId).publications).toHaveLength(3)
    for (const post of [unlinked, sibling]) expect(snapshots(workspaceId, post).h24).toEqual([])
    expect(snapshots(other, foreign).h24).toEqual([])
    await expect(ingestInsights(store, workspaceId, otherAccount, TOKEN, api)).rejects.toMatchObject({ code: 'accountMissing' })
  })

  it.each([21, 27, 100])('makes no request %i hours after publication, outside every window', async (hours) => {
    const { workspaceId, accountId, id } = await setup()
    vi.setSystemTime(after(hours))
    const api = graph()
    expect(await ingestInsights(store, workspaceId, accountId, TOKEN, api)).toEqual([{ publicationId: id, outcome: 'windowClosed' }])
    expect(api.fetch).not.toHaveBeenCalled()
  })

  it('never replaces an earlier reading, manual or its own, and fills the next window', async () => {
    const { workspaceId, accountId, id } = await setup()
    saveMetricSnapshot(store, workspaceId, manual(id))
    const api = graph()
    expect(await ingestInsights(store, workspaceId, accountId, TOKEN, api)).toEqual([{ publicationId: id, outcome: 'alreadyRecorded' }])
    expect(api.fetch).not.toHaveBeenCalled()
    vi.setSystemTime(after(72))
    const run = async () => (await ingestInsights(store, workspaceId, accountId, TOKEN, api))[0]!.outcome
    expect([await run(), await run()]).toEqual(['saved', 'alreadyRecorded'])
    expect(snapshots(workspaceId, id)).toMatchObject({ h24: [{ source: 'manual' }], h72: [{ source: 'api' }], d7: [] })
  })

  it('checks again after the request, because the records can change meanwhile', async () => {
    const { workspaceId, accountId, id } = await setup()
    const second = addAccount(workspaceId, 'second.account')
    const during = async (change: () => void) => (await ingestInsights(store, workspaceId, accountId, TOKEN, graph({
      insights: () => { change(); return json(insights(allInsights)) }
    })))[0]!.outcome
    const rename = (handle: string) => saveAccount(store, workspaceId, accountId, { platform: 'instagram', handle, focus: '' })

    expect(await during(() => vi.setSystemTime(after(27)))).toBe('windowClosed')
    vi.setSystemTime(after(24))
    expect(await during(() => setPublicationAccount(store, workspaceId, id, second))).toBe('notLinked')
    setPublicationAccount(store, workspaceId, id, accountId)
    expect(await during(() => rename('renamed.account'))).toBe('accountMismatch')
    rename('synthetic.account')
    expect(snapshots(workspaceId, id).h24).toEqual([])
    expect(await during(() => saveMetricSnapshot(store, workspaceId, manual(id)))).toBe('alreadyRecorded')
    expect(snapshots(workspaceId, id).h24).toMatchObject([{ source: 'manual' }])
  })
})

describe('failures', () => {
  it.each([
    [190, 'tokenRejected'], [10, 'permissionDenied'], [200, 'permissionDenied'], [4, 'rateLimited'], [80002, 'rateLimited'], [100, 'requestFailed']
  ] as const)('writes nothing for API error %i and reports %s', async (code, outcome) => {
    const { workspaceId, accountId, id } = await setup()
    const api = graph({ insights: () => json(apiError(code), 400) })
    expect(await ingestInsights(store, workspaceId, accountId, TOKEN, api)).toEqual([{ publicationId: id, outcome }])
    expect(snapshots(workspaceId, id).h24).toEqual([])
  })

  it.each([
    [100, ['requestFailed', 'saved'], 2], [190, ['tokenRejected', 'tokenRejected'], 1], [4, ['rateLimited', 'rateLimited'], 1]
  ] as const)('after API error %i on the first of two posts reports %j', async (code, outcomes, requests) => {
    const { workspaceId, accountId } = await setup()
    await addPost(workspaceId, 'Synthetic02', accountId)
    const answer = vi.fn<Reply>(() => json(insights(allInsights))).mockImplementationOnce(() => json(apiError(code), 400))
    const api = graph({ media: () => json({ data: [media(), media('Synthetic02', 'IMAGE', '1790')] }), insights: answer })
    const results = await ingestInsights(store, workspaceId, accountId, TOKEN, api)
    expect(results.map(({ outcome }) => outcome)).toEqual(outcomes)
    expect(answer).toHaveBeenCalledTimes(requests)
  })

  it.each([
    ['a negative value', insights({ reach: -1 })], ['a text value', insights({ reach: '12' })], ['a fraction', insights({ reach: 1.5 })],
    ['a metric without values', { data: [{ name: 'reach', period: 'lifetime' }] }], ['no data', {}], ['no object', 'text']
  ])('writes nothing for %s', async (_name, body) => {
    const { workspaceId, accountId, id } = await setup()
    expect(await ingestInsights(store, workspaceId, accountId, TOKEN, graph({ insights: () => json(body) }))).toMatchObject([{ outcome: 'malformedResponse' }])
    expect(snapshots(workspaceId, id).h24).toEqual([])
  })

  it('refuses an account or media id that is not a number', async () => {
    const { workspaceId, accountId } = await setup()
    const outcome = async (replies: Parameters<typeof graph>[0]) => (await ingestInsights(store, workspaceId, accountId, TOKEN, graph(replies)))[0]!.outcome
    expect(await outcome({ me: () => json({ user_id: '../1', username: 'synthetic.account' }) })).toBe('malformedResponse')
    expect(await outcome({ media: () => json({ data: [media('Synthetic01', 'IMAGE', '1/../me')] }) })).toBe('malformedResponse')
  })

  it('is not stopped by an unusual post it does not look for', async () => {
    const { workspaceId, accountId } = await setup()
    const api = graph({ media: () => json({ data: [{ id: '1' }, media('Unrelated1', 'NEW_TYPE', 'x'), media()] }) })
    expect(await ingestInsights(store, workspaceId, accountId, TOKEN, api)).toMatchObject([{ outcome: 'saved' }])
  })

  it('follows a bounded number of pages with the cursor only, and stops at the post it looks for', async () => {
    const { workspaceId, accountId } = await setup()
    const page = (data: unknown[]) => json({ data, paging: { cursors: { after: 'CURSOR' }, next: `https://example.org/?access_token=${TOKEN}` } })
    const outcome = async (reply: Reply) => {
      const api = graph({ media: reply })
      const [result] = await ingestInsights(store, workspaceId, accountId, TOKEN, api)
      const pages = api.urls.filter(({ pathname }) => pathname.endsWith('/media'))
      expect(api.urls.every(({ origin }) => origin === 'https://graph.instagram.com')).toBe(true)
      return [result!.outcome, pages.map(({ searchParams }) => searchParams.get('after'))]
    }
    expect(await outcome(() => page([media('Unrelated1')]))).toEqual(['mediaNotFound', [null, 'CURSOR', 'CURSOR', 'CURSOR', 'CURSOR']])
    expect(await outcome(({ searchParams }) => page([media(searchParams.has('after') ? 'Synthetic01' : 'synthetic01')]))).toEqual(['saved', [null, 'CURSOR']])
  })

  it('never lets the token out of an error', async () => {
    const replies: Reply[] = [
      () => json(apiError(190), 400), () => json(apiError(1)), () => new Response(TOKEN, { status: 502 }), () => json({ user_id: TOKEN, username: TOKEN }),
      (url) => { throw new TypeError(`Failed to fetch ${url.href}`, { cause: new Error(url.href) }) }
    ]
    for (const me of replies) {
      const error = await instagramClient(TOKEN, graph({ me })).readProfile().catch((reason: unknown) => reason) as Error
      expect(error).toBeInstanceOf(Error)
      expect([error.message, error.stack, String(error.cause), JSON.stringify(error)].join('\n')).not.toContain(TOKEN)
    }
  })

  it('gives up on a request that does not answer', async () => {
    const hanging = vi.fn<typeof fetch>((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error))
    }))
    await expect(instagramClient(TOKEN, { fetch: hanging, timeoutMs: 5 }).readProfile()).rejects.toMatchObject({ code: 'timedOut' })
  })
})
