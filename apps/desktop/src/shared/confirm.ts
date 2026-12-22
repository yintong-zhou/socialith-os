/** The confirmation window (ADR 0008). Main owns the texts and the decision; the page only shows them. */
export type ConfirmRequest = {
  title: string
  message: string
  detail?: string
  cancel: string
  confirm: string
  locale: 'en' | 'it'
  /** A destructive action: warning icon and danger button. */
  danger?: boolean
}

export type ConfirmContent = ConfirmRequest & { theme: 'light' | 'dark' }

/** What the confirmation preload exposes. The app page has no access to it. */
export type ConfirmApi = {
  read(): Promise<ConfirmContent | null>
  ready(height: number): void
  answer(approved: boolean): void
}
