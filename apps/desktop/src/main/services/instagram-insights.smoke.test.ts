import { expect, it } from 'vitest'
import { METRICS } from '../../shared/publications'
import { InstagramFailure, instagramClient } from './instagram-insights'

// Reads one real post, only with the owner's authorization. Set both variables in your own shell; the token never goes into a file.
const token = process.env['SOCIALITH_TEST_INSTAGRAM_TOKEN']
const shortcode = process.env['SOCIALITH_TEST_INSTAGRAM_SHORTCODE']

/** Checks shapes only, so a failure prints a step name or an error code, never account data. */
it.skipIf(!token || !shortcode)('reads the insights of a real post without writing anything', async () => {
  const client = instagramClient(token!)
  const run = async (): Promise<string> => {
    const { user_id: userId } = await client.readProfile()
    const media = (await client.findMedia(userId, new Set([shortcode!]))).get(shortcode!)
    if (!media) return 'mediaNotFound'
    const metrics = await client.readMetrics(media)
    return METRICS.every((metric) => metrics[metric].quality === 'missing') ? 'allMissing' : 'read'
  }
  const outcome = await run().catch((error: unknown) => error instanceof InstagramFailure ? error.code : 'unexpectedError')
  // A recent post can have no data yet, and that is a valid answer.
  expect(['read', 'allMissing']).toContain(outcome)
}, 180_000)
