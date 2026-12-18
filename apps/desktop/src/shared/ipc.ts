// The IPC allowlist (SECURITY.md §6): one channel per operation, listed only here.
// The preload exposes each one as a named function; main registers one validated handler per channel.
export const IPC = {
  openExternal: 'shell:open-external'
} as const

/** What the preload exposes on `window.socialith`. */
export type SocialithApi = {
  /** Opens an https URL in the default browser. Main rejects anything else. */
  openExternal: (url: string) => Promise<void>
}
