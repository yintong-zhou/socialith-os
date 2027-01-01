import { ArrowDown, ArrowUp, Film, Image, Paperclip, Plus, X } from 'lucide-react'
import { useState, type Ref } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { MAX_DRAFT_ASSETS, type StudioAsset } from '../../../../shared/studio'
import { useMediaPreview } from './use-media-preview'

export function MediaView({ workspaceId, asset }: { workspaceId: string; asset: StudioAsset }) {
  const { m: { studio } } = useI18n()
  const { preview, error, fail } = useMediaPreview(workspaceId, asset.id)

  if (error) return <p className="p-4 text-text-secondary" role="status">{studio.errors[error]}</p>
  if (!preview) return <Skeleton label={studio.loading} rows={1} className="w-full [&>div]:h-44" />
  const label = asset.originalName ?? studio.unnamedAsset
  return preview.mime.startsWith('video/') ? (
    <video src={preview.url} controls preload="metadata" aria-label={label}
      className="max-h-80 w-full" onError={fail} />
  ) : (
    <img src={preview.url} alt={label} className="max-h-80 w-full object-contain" onError={fail} />
  )
}

type AssetPanelProps = {
  workspaceId: string
  assets: StudioAsset[]
  assetIds: string[]
  onChange: (ids: string[]) => void
  onImport: () => void
  disabled: boolean
  importing: boolean
  readOnly: boolean
  previewRef?: Ref<HTMLElement>
}

export function AssetPanel({ workspaceId, assets, assetIds, onChange, onImport, disabled, importing, readOnly, previewRef }: AssetPanelProps) {
  const { locale, m: { studio, notes: { create: notes } } } = useI18n()
  const [previewId, setPreviewId] = useState<string>()
  const selected = assets.find(({ id }) => id === (previewId ?? assetIds[0]))
  const canAttach = !disabled && !readOnly && assetIds.length < MAX_DRAFT_ASSETS
  const numbers = new Intl.NumberFormat(intlLocale[locale], { maximumFractionDigits: 2 })
  const nameOf = (asset: StudioAsset) => asset.originalName ?? studio.unnamedAsset

  function move(index: number, offset: number): void {
    const reordered = [...assetIds]
    const [asset] = reordered.splice(index, 1)
    if (asset === undefined) return
    reordered.splice(index + offset, 0, asset)
    onChange(reordered)
  }

  return (
    <Card className="min-w-0 space-y-5">
      <section ref={previewRef} tabIndex={previewRef ? -1 : undefined} aria-label={studio.preview}>
        <h2 className="mb-3 text-section-title">{studio.preview}</h2>
        <div className="grid min-h-44 place-items-center overflow-hidden rounded-input border bg-bg">
          {selected ? <MediaView key={selected.id} workspaceId={workspaceId} asset={selected} /> :
            <p className="p-4 text-text-secondary">{studio.noPreview}</p>}
        </div>
      </section>
      {assetIds.length > 0 && (
        <section>
          <div className="mb-2 flex items-center gap-1">
            <h2 className="text-section-title">{studio.attachments}</h2>
            <InfoNote about={studio.attachments}><p>{notes.mediaOrder}</p></InfoNote>
          </div>
          <ol className="space-y-1">
            {assetIds.map((id, index) => {
              const asset = assets.find((item) => item.id === id)
              const name = asset ? nameOf(asset) : studio.errors.assetMissing
              return (
                <li key={id} className="flex flex-wrap items-center gap-x-1 rounded-input border pl-2">
                  <span className="min-w-5 text-caption text-text-muted tabular-nums">{index + 1}</span>
                  <button type="button" className="min-w-0 flex-1 truncate py-2 text-left text-label hover:text-primary"
                    onClick={() => setPreviewId(id)} data-tooltip={name} aria-pressed={selected?.id === id}>{name}</button>
                  {!readOnly && (
                    <div className="flex">
                      <Button variant="icon" disabled={disabled || index === 0} title={studio.up(name)}
                        aria-label={studio.up(name)} onClick={() => move(index, -1)}><ArrowUp aria-hidden /></Button>
                      <Button variant="icon" disabled={disabled || index === assetIds.length - 1} title={studio.down(name)}
                        aria-label={studio.down(name)} onClick={() => move(index, 1)}><ArrowDown aria-hidden /></Button>
                      <Button variant="icon" disabled={disabled} title={studio.remove(name)} aria-label={studio.remove(name)}
                        onClick={() => onChange(assetIds.filter((assetId) => assetId !== id))}><X aria-hidden /></Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
          {/* The review dialog shows this panel too, so whoever approves the post reads it. */}
          {assets.some(({ id, aiImage, aiBackground }) => assetIds.includes(id) && (aiImage || aiBackground)) &&
            <p className="mt-2 text-caption text-text-secondary">{studio.aiImage.labelReminder}</p>}
        </section>
      )}
      {!readOnly && (
        <section className="border-t pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <h2 className="text-section-title">{studio.library}</h2>
              <InfoNote about={studio.library}><p>{notes.library}</p></InfoNote>
            </div>
            <Button variant="secondary" disabled={disabled} loading={importing} onClick={onImport}>
              {!importing && <Plus aria-hidden />}{importing ? studio.importing : studio.importAsset}
            </Button>
          </div>
          {assets.length === 0 ? <p className="text-text-secondary">{studio.noAssets}</p> : (
            <ul className="max-h-64 divide-y overflow-y-auto overscroll-contain">
              {assets.map((asset) => {
                const name = nameOf(asset)
                const Icon = asset.mime.startsWith('video/') ? Film : Image
                return (
                  <li key={asset.id} className="flex items-center gap-2 py-1">
                    <button type="button" aria-pressed={selected?.id === asset.id}
                      className={cn('flex min-w-0 flex-1 items-center gap-2 rounded-input px-2 py-2 text-left hover:bg-surface-raised',
                        selected?.id === asset.id && 'bg-primary-soft')} onClick={() => setPreviewId(asset.id)}>
                      <Icon aria-hidden className="size-4 shrink-0 text-text-muted" />
                      <span className="min-w-0">
                        <span className="block truncate text-label" data-tooltip={name}>{name}</span>
                        <span className="block text-caption text-text-muted">
                          {asset.mime} · {studio.assetSize(numbers.format(asset.size / 1_000_000))} · {studio.assetOrigins[asset.origin]}
                        </span>
                        {asset.aiImage && <span className="block truncate text-caption text-text-muted" data-tooltip={asset.aiImage.prompt}>{studio.aiImage.madeFrom(asset.aiImage.prompt)}</span>}
                        {asset.aiBackground && <span className="block text-caption text-text-muted">{studio.render.aiBackground}</span>}
                        {asset.syntheticVoice && <span className="block text-caption text-text-muted">{studio.reelVoice.inReel(asset.syntheticVoice)}</span>}
                      </span>
                    </button>
                    <Button variant="icon" disabled={!canAttach || assetIds.includes(asset.id)} title={studio.add(name)}
                      aria-label={studio.add(name)} onClick={() => { onChange([...assetIds, asset.id]); setPreviewId(asset.id) }}>
                      <Paperclip aria-hidden />
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
    </Card>
  )
}
