import { useI18n } from '@/i18n'
import type { StudioVersion } from '../../../../shared/studio'
import type { BackgroundProvenance } from '../../../../shared/studio-render'

export function RenderProvenance({ version }: { version?: StudioVersion }) {
  const { m: { studio: { render, unnamedAsset } } } = useI18n()
  if (!version?.mediaProvenance) return null
  const sources = new Map<string, { source: BackgroundProvenance; positions: number[] }>()
  for (const [index, id] of version.assetIds.entries()) {
    const source = version.mediaProvenance[id]
    if (!source) continue
    const key = JSON.stringify(source)
    const group = sources.get(key)
    if (group) group.positions.push(index + 1)
    else sources.set(key, { source, positions: [index + 1] })
  }
  return (
    <section className="space-y-2 rounded-input border p-3">
      <h3 className="text-label">{render.backgroundRights}</h3>
      <ul className="divide-y">
        {[...sources].map(([key, { source: { sourceName, sourceSha256, rights, ai }, positions }]) => (
          <li key={key} className="space-y-1 py-2 text-label">
            <p className="break-words font-medium">{sourceName || unnamedAsset}</p>
            <p className="text-text-secondary">{render.backgroundPositions(positions.join(', '))}</p>
            {ai && <p>{render.aiBackground}</p>}
            <p>{render.rights[rights.type]}</p>
            {rights.type === 'licensed' && <p className="break-words">{render.licenseReference} · {rights.reference}</p>}
            <p className="break-all text-text-secondary">{render.sourceHash} <code>{sourceSha256}</code></p>
          </li>
        ))}
      </ul>
    </section>
  )
}
