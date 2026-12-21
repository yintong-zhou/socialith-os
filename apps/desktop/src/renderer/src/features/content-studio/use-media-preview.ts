import { useEffect, useState } from 'react'
import type { StudioError } from '../../../../shared/studio'

/** Loads an asset over IPC into a blob URL, revoked on unmount. Key the caller by asset ID so state resets per asset. */
export function useMediaPreview(workspaceId: string, assetId: string) {
  const [preview, setPreview] = useState<{ url: string; mime: string }>()
  const [error, setError] = useState<StudioError>()

  useEffect(() => {
    let active = true
    let url: string | undefined
    void window.socialith.readStudioPreview(workspaceId, assetId).then((result) => {
      if (!active) return
      if (!result.ok) {
        setError(result.error)
        return
      }
      const { mime, bytes } = result.value
      url = URL.createObjectURL(new Blob([bytes], { type: mime }))
      setPreview({ url, mime })
    }).catch(() => { if (active) setError('previewUnavailable') })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [workspaceId, assetId])

  return { preview, error, fail: () => setError('previewUnavailable') }
}
