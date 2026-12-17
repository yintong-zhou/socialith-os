import type { Messages } from './en'

export const it: Messages = {
  nav: {
    label: 'Navigazione principale',
    modules: 'Moduli',
    overview: 'Panoramica',
    research: 'Ricerca',
    strategy: 'Strategia',
    contentStudio: 'Content Studio',
    publishing: 'Pubblicazione',
    analytics: 'Analytics',
    community: 'Community',
    automation: 'Automazioni',
    settings: 'Impostazioni'
  },
  shell: {
    workspace: 'Workspace',
    breadcrumb: 'Percorso',
    search: 'Cerca',
    notifications: 'Notifiche',
    account: 'Account',
    switchToLight: 'Passa al tema chiaro',
    switchToDark: 'Passa al tema scuro',
    switchLanguage: 'Switch to English'
  },
  status: {
    draft: 'Bozza',
    inReview: 'In revisione',
    scheduled: 'Programmato',
    published: 'Pubblicato',
    failed: 'Non riuscito'
  },
  overview: {
    title: 'Panoramica',
    sampleData: 'Dati di esempio',
    subtitle: 'Le tue attività social, a colpo d’occhio.',
    period: 'Periodo',
    periods: { last7: 'Ultimi 7 giorni', last30: 'Ultimi 30 giorni', last90: 'Ultimi 90 giorni' },
    createContent: 'Crea contenuto',
    vsPrevious: 'rispetto ai 30 giorni precedenti',
    kpi: {
      reach: 'Copertura totale',
      engagementRate: 'Tasso di engagement',
      publishedPosts: 'Post pubblicati',
      newFollowers: 'Nuovi follower'
    },
    chart: {
      title: 'Andamento',
      reach: 'Copertura',
      engagementRate: 'Tasso di engagement',
      reachAxis: 'Copertura (K)',
      engagementAxis: 'Tasso di engagement (%)',
      week: 'Settimana del',
      viewAsTable: 'Vedi come tabella',
      viewAsChart: 'Vedi come grafico',
      caption: 'Totali settimanali · dati di esempio sintetici'
    },
    ai: {
      title: 'Centro azioni AI',
      intro: 'I suggerimenti attendono la tua revisione. Nulla viene pubblicato senza approvazione.',
      reviewDrafts: 'Rivedi 3 bozze',
      reviewDraftsSource: 'Content Studio · dal brief Winter launch',
      exploreTrends: 'Esplora 2 trend',
      exploreTrendsSource: 'Ricerca · rilevati il 16 dic',
      approveReplies: 'Approva 5 risposte suggerite',
      approveRepliesSource: 'Community · commenti Instagram',
      review: 'Rivedi',
      explore: 'Esplora',
      viewAll: 'Vedi tutti i suggerimenti'
    },
    upcoming: {
      title: 'Contenuti in arrivo',
      openCalendar: 'Apri calendario',
      platform: 'Piattaforma',
      contentTitle: 'Titolo',
      schedule: 'Programmazione',
      status: 'Stato'
    }
  },
  empty: {
    title: (module: string): string => `${module}: non ancora disponibile`,
    body: 'Questo modulo è in programma. Qui non c’è nulla collegato ai tuoi account.',
    back: 'Torna alla panoramica'
  }
}
