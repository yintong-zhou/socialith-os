export const en = {
  nav: {
    label: 'Main navigation',
    modules: 'Modules',
    overview: 'Overview',
    research: 'Research',
    strategy: 'Strategy',
    contentStudio: 'Content Studio',
    publishing: 'Publishing',
    analytics: 'Analytics',
    community: 'Community',
    automation: 'Automation',
    settings: 'Settings'
  },
  shell: {
    workspace: 'Workspace',
    breadcrumb: 'Breadcrumb',
    search: 'Search',
    notifications: 'Notifications',
    account: 'Account',
    switchToLight: 'Switch to light theme',
    switchToDark: 'Switch to dark theme',
    switchLanguage: 'Passa all’italiano'
  },
  status: {
    draft: 'Draft',
    inReview: 'In review',
    scheduled: 'Scheduled',
    published: 'Published',
    failed: 'Failed'
  },
  overview: {
    title: 'Overview',
    sampleData: 'Sample data',
    subtitle: 'Your social operations, at a glance.',
    period: 'Period',
    periods: { last7: 'Last 7 days', last30: 'Last 30 days', last90: 'Last 90 days' },
    createContent: 'Create content',
    vsPrevious: 'vs previous 30 days',
    kpi: {
      reach: 'Total reach',
      engagementRate: 'Engagement rate',
      publishedPosts: 'Published posts',
      newFollowers: 'New followers'
    },
    chart: {
      title: 'Performance',
      reach: 'Reach',
      engagementRate: 'Engagement rate',
      reachAxis: 'Reach (K)',
      engagementAxis: 'Engagement rate (%)',
      week: 'Week of',
      viewAsTable: 'View as table',
      viewAsChart: 'View as chart',
      caption: 'Weekly totals · synthetic sample data'
    },
    ai: {
      title: 'AI action center',
      intro: 'Suggestions wait for your review. Nothing is published without approval.',
      reviewDrafts: 'Review 3 drafts',
      reviewDraftsSource: 'Content Studio · from the Winter launch brief',
      exploreTrends: 'Explore 2 trends',
      exploreTrendsSource: 'Research · detected Dec 16',
      approveReplies: 'Approve 5 suggested replies',
      approveRepliesSource: 'Community · Instagram comments',
      review: 'Review',
      explore: 'Explore',
      viewAll: 'View all suggestions'
    },
    upcoming: {
      title: 'Upcoming content',
      openCalendar: 'Open calendar',
      platform: 'Platform',
      contentTitle: 'Title',
      schedule: 'Schedule',
      status: 'Status'
    }
  },
  empty: {
    title: (module: string): string => `${module} isn't available yet`,
    body: 'This module is planned. Nothing here is connected to your accounts.',
    back: 'Back to Overview'
  }
}

export type Messages = typeof en
