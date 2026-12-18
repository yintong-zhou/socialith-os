import type { SocialithApi } from '../../shared/ipc'

declare global {
  interface Window {
    socialith: SocialithApi
  }
}
