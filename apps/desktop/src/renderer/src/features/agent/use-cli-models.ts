import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/i18n'
import type { CliProvider } from '../../../../shared/ai-provider'
import type { CodexModel, ModelListResult } from '../../../../shared/content-fields'

export type CliListStatus = Exclude<ModelListResult['status'], 'ready'> | 'error'

/** The models of one CLI. The list takes that CLI's single session slot while it loads, and it stops when the page goes away. */
export function useCliModels(provider: CliProvider, workspaceId: string) {
  const { locale } = useI18n()
  const [models, setModels] = useState<CodexModel[]>()
  const [status, setStatus] = useState<CliListStatus>()
  const [loading, setLoading] = useState(false)
  const turn = useRef<string | undefined>(undefined)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
      turn.current = undefined
    }
  }, [])

  async function load() {
    // Nothing would cancel a list started after the page is gone.
    if (!mounted.current || turn.current || !workspaceId) return
    const id = crypto.randomUUID()
    turn.current = id
    setLoading(true)
    setStatus(undefined)
    try {
      const listed = await window.socialith.listGenerationModels(id, workspaceId, provider, locale)
      if (turn.current !== id) return
      if (listed.status === 'ready') setModels(listed.models)
      else setStatus(listed.status)
    } catch { if (turn.current === id) setStatus('error') }
    finally { if (turn.current === id) { turn.current = undefined; setLoading(false) } }
  }

  return { models, status, loading, load }
}
