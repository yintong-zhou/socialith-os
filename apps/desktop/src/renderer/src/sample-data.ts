// SYNTHETIC SAMPLE DATA (brand guide §10). Not connected to any account; never present it as real.
import type { Status } from '@/components/ui/badge'

export const sampleWorkspaces = [
  { id: 'ws_demo_north', name: 'Northwind Studio' },
  { id: 'ws_demo_tidal', name: 'Tidal Kitchen' }
]

/** KPIs for the last 30 days vs the previous 30. Values match the weekly series below. */
export const sampleKpis = {
  reach: { value: 128_400, deltaRatio: 0.128 },
  engagementRate: { value: 4.82, deltaPoints: 0.6 },
  publishedPosts: { value: 48, delta: 8 },
  newFollowers: { value: 2_340, deltaRatio: 0.091 }
}

/** Weekly totals; the last four weeks sum to the reach KPI and average to the engagement KPI. */
export const samplePerformance = [
  { weekStart: '2026-10-26', reachK: 26.1, engagementRate: 4.1 },
  { weekStart: '2026-11-02', reachK: 28.9, engagementRate: 4.3 },
  { weekStart: '2026-11-09', reachK: 27.4, engagementRate: 4.0 },
  { weekStart: '2026-11-16', reachK: 31.4, engagementRate: 4.48 },
  { weekStart: '2026-11-23', reachK: 27.1, engagementRate: 4.6 },
  { weekStart: '2026-11-30', reachK: 30.2, engagementRate: 4.75 },
  { weekStart: '2026-12-07', reachK: 33.6, engagementRate: 4.85 },
  { weekStart: '2026-12-14', reachK: 37.5, engagementRate: 5.08 }
]

export const sampleUpcoming: { id: string; platform: string; title: string; scheduledAt: string; status: Status }[] = [
  { id: 'post_1', platform: 'Instagram', title: 'Winter launch teaser · 15s reel', scheduledAt: '2026-12-19T18:30', status: 'scheduled' },
  { id: 'post_2', platform: 'LinkedIn', title: 'Behind the scenes with the product team', scheduledAt: '2026-12-20T10:00', status: 'inReview' },
  { id: 'post_3', platform: 'TikTok', title: 'Creator collab unboxing', scheduledAt: '2026-12-22T17:00', status: 'draft' },
  { id: 'post_4', platform: 'Instagram', title: 'Holiday opening hours', scheduledAt: '2026-12-23T09:00', status: 'scheduled' },
  { id: 'post_5', platform: 'LinkedIn', title: 'Year in review', scheduledAt: '2026-12-31T12:00', status: 'draft' }
]
