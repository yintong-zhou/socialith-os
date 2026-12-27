import type { ProviderRunStatus } from '../../shared/ai-provider'

export type Fetch = typeof globalThis.fetch
export type Failure = { status: Exclude<ProviderRunStatus, 'completed'> }

/**
 * Runs one request to a provider under the caller's signal and a timeout. Never throws; errors are reduced to a status
 * so no header, key or response body can reach a log or the renderer (ADR 0006).
 */
export async function call<T extends { status: ProviderRunStatus }>(
  fetchFn: Fetch, url: string, init: RequestInit, signal: AbortSignal | undefined, timeoutMs: number,
  statusFor: (response: Response) => Failure['status'] | Promise<Failure['status']>, read: (response: Response) => Promise<T | Failure>
): Promise<T | Failure> {
  if (signal?.aborted) return { status: 'cancelled' }
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
  const cancel = () => controller.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const response = await fetchFn(url, { ...init, signal: controller.signal })
    if (!response.ok) {
      const status = await statusFor(response)
      void response.body?.cancel().catch(() => {})
      return { status }
    }
    return await read(response)
  } catch {
    return { status: timedOut ? 'timed_out' : signal?.aborted ? 'cancelled' : 'provider_error' }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
