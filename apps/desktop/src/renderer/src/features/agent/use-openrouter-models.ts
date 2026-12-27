import { useCallback, useRef, useState } from 'react'
import type { OpenRouterModel, OpenRouterModelsResult } from '../../../../shared/ai-provider'

export type OpenRouterListStatus = Exclude<OpenRouterModelsResult['status'], 'completed'> | 'error'

/** The OpenRouter models. The key is checked on each load, because it can change in Settings meanwhile. */
export function useOpenRouterModels() {
  const [models, setModels] = useState<OpenRouterModel[]>()
  const [status, setStatus] = useState<OpenRouterListStatus>()
  const [loading, setLoading] = useState(false)
  const running = useRef(false)

  const load = useCallback(async () => {
    // A page can ask again before the first answer.
    if (running.current) return
    running.current = true
    setLoading(true)
    setStatus(undefined)
    try {
      // The list is a network call in main: only fetch it when a key can be used.
      const { configured } = await window.socialith.inspectOpenRouter()
      if (!configured) { setModels(undefined); setStatus('not_configured'); return }
      const listed = await window.socialith.listOpenRouterModels()
      if (listed.status === 'completed') setModels(listed.models)
      else setStatus(listed.status)
    } catch { setStatus('error') }
    finally { running.current = false; setLoading(false) }
  }, [])

  return { models, status, loading, load }
}
