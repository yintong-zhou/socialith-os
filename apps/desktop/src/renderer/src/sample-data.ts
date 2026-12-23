// SYNTHETIC SAMPLE DATA (brand guide §10). Not connected to any account; never present it as real.
import type { Status } from '@/components/ui/badge'

export const sampleUpcoming: { id: string; platform: string; title: string; scheduledAt: string; status: Status }[] = [
  { id: 'post_1', platform: 'Instagram', title: 'Winter launch teaser · 15s reel', scheduledAt: '2026-12-19T18:30', status: 'scheduled' },
  { id: 'post_2', platform: 'LinkedIn', title: 'Behind the scenes with the product team', scheduledAt: '2026-12-20T10:00', status: 'inReview' },
  { id: 'post_3', platform: 'TikTok', title: 'Creator collab unboxing', scheduledAt: '2026-12-22T17:00', status: 'draft' },
  { id: 'post_4', platform: 'Instagram', title: 'Holiday opening hours', scheduledAt: '2026-12-23T09:00', status: 'scheduled' },
  { id: 'post_5', platform: 'LinkedIn', title: 'Year in review', scheduledAt: '2026-12-31T12:00', status: 'draft' }
]
