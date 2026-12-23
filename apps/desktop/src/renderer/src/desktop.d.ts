import type { ConfirmApi } from '../../shared/confirm'
import type { SocialithApi } from '../../shared/ipc'

declare global {
  interface Window {
    socialith: SocialithApi
    /** Only in the confirmation window (ADR 0008). */
    confirmation: ConfirmApi
  }
}
