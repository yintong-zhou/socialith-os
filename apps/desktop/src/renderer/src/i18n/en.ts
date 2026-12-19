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
  research: {
    addIdea: 'Add idea',
    title: 'Idea title',
    source: 'Source URL',
    niche: 'Niche',
    evidence: 'Evidence',
    status: 'Status',
    statuses: { saved: 'Saved', shortlisted: 'Shortlisted', archived: 'Archived' },
    save: 'Save idea',
    cancel: 'Cancel',
    saved: 'Idea saved.',
    openSource: 'Open source',
    search: 'Search ideas',
    allNiches: 'All niches',
    allStatuses: 'All statuses',
    noResults: 'No ideas match these filters.',
    empty: 'No ideas in this workspace yet.',
    clearFilters: 'Clear filters',
    duplicate: 'This idea is already in the backlog.',
    openExisting: 'Open existing idea',
    invalidSource: 'Enter an HTTPS source URL without credentials.',
    operationFailed: 'The request could not be completed.',
    loading: 'Loading…',
    retry: 'Try again',
    newWorkspace: 'New workspace'
  },
  mcp: {
    title: 'MCP access',
    workspace: 'Local workspace',
    workspaceName: 'Workspace name',
    createWorkspace: 'Create workspace',
    start: 'Start MCP',
    stop: 'Stop MCP',
    clients: 'Client access',
    tools: 'Allowed tools',
    grant: 'Grant access',
    revoke: 'Revoke',
    expires: 'Expires',
    audit: 'Recent audit events',
    refresh: 'Refresh',
    copied: 'Access token copied. Paste it into the local MCP client.',
    error: 'The MCP request could not be completed.',
    emptyAudit: 'No audit events for this workspace.',
    environmentClient: 'The environment-configured client is active for this workspace.',
    actions: {
      get_workspace: 'Read workspace',
      list_assets: 'List assets',
      list_drafts: 'List drafts',
      get_draft: 'Read drafts',
      create_draft: 'Create drafts',
      update_draft: 'Revise drafts',
      archive_draft: 'Archive drafts',
      grant_client: 'Grant client access',
      revoke_client: 'Revoke client access',
      unknown_tool: 'Unrecognized tool',
      unknown_resource: 'Unrecognized resource'
    },
    actors: {
      agent: 'Agent',
      human: 'User'
    },
    outcomes: {
      succeeded: 'Succeeded',
      denied: 'Denied',
      failed: 'Failed'
    }
  },
  empty: {
    title: (module: string): string => `${module} isn't available yet`,
    body: 'This module is planned. Nothing here is connected to your accounts.',
    back: 'Back to Overview'
  }
}

export type Messages = typeof en
