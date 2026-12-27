import { ChevronLeft, ChevronRight, CircleAlert, Eye, ImageOff, Smartphone, VideoOff, type LucideIcon } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { phonePreviewLayout } from '../../../../shared/phone-preview'
import type { DraftFields, StudioAsset } from '../../../../shared/studio'
import { useMediaPreview } from './use-media-preview'

// Instagram folds feed captions after roughly 125 characters.
const CAPTION_FOLD = 125
// The Reel stage stays dark in both themes, built from tokens: --text is dark in light mode, --bg is dark in dark mode.
const reelStage = 'bg-text text-bg dark:bg-bg dark:text-text'

function PhoneMedia({ workspaceId, asset, autoPlay = false }: { workspaceId: string; asset: StudioAsset; autoPlay?: boolean }) {
  const { m: { studio } } = useI18n()
  const { preview, error, fail } = useMediaPreview(workspaceId, asset.id)
  if (error) return <p className="grid size-full place-items-center p-4 text-center text-caption" role="status">{studio.errors[error]}</p>
  // The stage has the color of the placeholder in a feed post, and stays dark in a Reel.
  if (!preview) return <Skeleton label={studio.loading} rows={1} className="size-full [&>div]:h-full [&>div]:bg-current/10" />
  const label = asset.originalName ?? studio.unnamedAsset
  return preview.mime.startsWith('video/') ? (
    <video src={preview.url} controls muted playsInline preload="metadata" autoPlay={autoPlay} loop={autoPlay}
      aria-label={label} className="size-full object-cover" onError={fail} />
  ) : (
    <img src={preview.url} alt={label} className="size-full object-cover" onError={fail} />
  )
}

function Placeholder({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="grid size-full place-content-center justify-items-center gap-2 p-6 text-center text-caption">
      <Icon aria-hidden className="size-6 opacity-70" />
      <p>{text}</p>
    </div>
  )
}

function Caption({ handle, caption, className }: { handle: string; caption: string; className?: string }) {
  const { m: { phonePreview: t } } = useI18n()
  const [open, setOpen] = useState(false)
  const text = caption.trim()
  // ponytail: character heuristic, not measured overflow; a ResizeObserver check if short captions ever clip.
  const foldable = text.length > CAPTION_FOLD || text.includes('\n')
  if (!text) return <p className={cn('text-caption opacity-70', className)}>{t.noCaption}</p>
  return (
    <div className={cn('text-caption', className)}>
      <p className={cn('whitespace-pre-wrap break-words', foldable && !open && 'line-clamp-2',
        open && 'pointer-events-auto max-h-40 overflow-y-auto overscroll-contain')}>
        <span className="font-medium">{handle}</span> {text}
      </p>
      {foldable && (
        <button type="button" className="pointer-events-auto opacity-70 hover:opacity-100" aria-expanded={open}
          onClick={() => setOpen(!open)}>{open ? t.less : t.more}</button>
      )}
    </div>
  )
}

function Carousel({ workspaceId, media }: { workspaceId: string; media: StudioAsset[] }) {
  const { m: { phonePreview: t } } = useI18n()
  const [index, setIndex] = useState(0)
  const current = Math.min(index, media.length - 1)
  const asset = media[current]
  if (!asset) return null
  const arrow = 'absolute top-1/2 size-8 -translate-y-1/2 rounded-full bg-surface/85 text-text hover:bg-surface [&_svg]:size-4'
  return (
    <>
      <PhoneMedia key={asset.id} workspaceId={workspaceId} asset={asset} />
      {media.length > 1 && (
        <>
          <p className="absolute top-2 right-2 rounded-full bg-surface/85 px-2 text-caption text-text tabular-nums" aria-live="polite">
            <span aria-hidden>{current + 1}/{media.length}</span>
            <span className="sr-only">{t.position(current + 1, media.length)}</span>
          </p>
          <Button variant="icon" className={cn(arrow, 'left-1.5')} disabled={current === 0}
            aria-label={t.previous} title={t.previous} onClick={() => setIndex(current - 1)}><ChevronLeft aria-hidden /></Button>
          <Button variant="icon" className={cn(arrow, 'right-1.5')} disabled={current === media.length - 1}
            aria-label={t.next} title={t.next} onClick={() => setIndex(current + 1)}><ChevronRight aria-hidden /></Button>
          <span aria-hidden className="absolute inset-x-0 bottom-2 flex justify-center gap-1">
            {media.map(({ id }, dot) => (
              <span key={id} className={cn('size-1.5 rounded-full', dot === current ? 'bg-primary' : 'bg-surface/70')} />
            ))}
          </span>
        </>
      )}
    </>
  )
}

type PhonePreviewProps = { workspaceId: string; workspaceName: string; fields: DraftFields; assets: StudioAsset[] }

/** A generic phone mockup of the current draft. It never publishes and must not look like a real Instagram screen. */
export function PhonePreview({ workspaceId, workspaceName, fields, assets }: PhonePreviewProps) {
  const { m: { phonePreview: t, studio } } = useI18n()
  const autoPlay = useReducedMotion() === false
  const { kind, media, issue } = phonePreviewLayout(fields.format, fields.assetIds, assets)
  const note = issue === 'noFormat' ? t.noFormat : issue === 'noMedia' ? t.noMedia : issue && studio.errors[issue]
  const [first] = media

  return (
    <Card className="min-w-0 space-y-3" aria-labelledby="phone-preview-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="phone-preview-title" className="text-section-title">{t.title}</h2>
        <Badge><Eye aria-hidden />{t.notPublished}</Badge>
      </div>
      <p className="text-caption text-text-muted">{t.disclaimer}</p>
      <div role="group" aria-label={fields.format ? t.mockup(studio.formats[fields.format]) : t.title}
        className="mx-auto w-full max-w-72 rounded-[2.25rem] border bg-surface-raised p-2">
        <div aria-hidden className="mx-auto mb-2 h-1.5 w-14 rounded-full bg-border" />
        <div className="overflow-hidden rounded-[1.75rem] border bg-surface">
          {kind === 'reel' ? (
            <div className={cn('relative aspect-[9/16]', reelStage)}>
              {first ? <PhoneMedia key={first.id} workspaceId={workspaceId} asset={first} autoPlay={autoPlay} />
                : <Placeholder icon={VideoOff} text={note ?? ''} />}
              {/* Sits above the native video controls so the scrim never covers them. */}
              <div className="pointer-events-none absolute inset-x-0 bottom-12 bg-linear-to-t from-text/80 px-3 pt-10 pb-2 dark:from-bg/80">
                <Caption handle={workspaceName} caption={fields.caption} />
              </div>
            </div>
          ) : kind === 'feed' ? (
            <>
              <div className="flex items-center gap-2 px-3 py-2">
                <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-caption font-medium text-primary">
                  {workspaceName.trim().charAt(0).toUpperCase()}
                </span>
                <span className="truncate text-label">{workspaceName}</span>
              </div>
              <div className="relative aspect-[4/5] bg-surface-raised text-text-secondary">
                {fields.format === 'carousel' && media.length > 0 ? <Carousel workspaceId={workspaceId} media={media} />
                  : first ? <PhoneMedia key={first.id} workspaceId={workspaceId} asset={first} />
                    : <Placeholder icon={ImageOff} text={note ?? ''} />}
              </div>
              <Caption handle={workspaceName} caption={fields.caption} className="px-3 py-3" />
            </>
          ) : (
            <div className="aspect-[9/16] text-text-secondary"><Placeholder icon={Smartphone} text={t.noFormat} /></div>
          )}
        </div>
      </div>
      {note && media.length > 0 && (
        <p className="flex items-start gap-2 text-caption text-text-secondary">
          <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />{note}
        </p>
      )}
    </Card>
  )
}
