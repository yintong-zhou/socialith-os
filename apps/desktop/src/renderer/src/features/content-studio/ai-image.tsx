import { Sparkles } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useKeepPage } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { RunProgress } from '@/features/activity/run-progress'
import { useCliStatus } from '@/features/agent/model-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { cliModels } from '../../../../shared/ai-defaults'
import { MAX_IMAGE_PROMPT_LENGTH, type GenerateImageResult } from '../../../../shared/image-generation'
import type { PlanSlot } from '../../../../shared/plan'
import { MAX_DRAFT_ASSETS, type DraftFields, type StudioAsset } from '../../../../shared/studio'
import { MediaView } from './asset-panel'
import { StudioModel, useStudioModel } from './studio-model'

/**
 * YIN-76: Codex makes an image, or changes a copy of one of this workspace. The result is a new file in the asset library:
 * it joins the draft only when the operator adds it.
 */
export function AiImagePanel({ workspaceId, fields, slot, assets, disabled, onCreated, onAttach, onWork }: {
  workspaceId: string; fields: DraftFields; slot: PlanSlot | undefined; assets: StudioAsset[]; disabled: boolean
  onCreated: (asset: StudioAsset) => void; onAttach: (id: string) => void
  /** True while a run is in progress: opening another draft would end it. A finished image is already in the library. */
  onWork: (working: boolean) => void
}) {
  const { locale, m: { studio } } = useI18n()
  const t = studio.aiImage
  const cliStatus = useCliStatus()
  const model = useStudioModel(workspaceId)
  const [sourceId, setSourceId] = useState('')
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  /** The last run, also after its end. */
  const [runId, setRunId] = useState<string>()
  const [problem, setProblem] = useState<Exclude<GenerateImageResult['status'], 'completed'> | 'error'>()
  const [created, setCreated] = useState<StudioAsset>()
  const turn = useRef<string | undefined>(undefined)
  const promptField = useRef<HTMLTextAreaElement>(null)
  const fieldPrefix = useId()
  useEffect(() => () => {
    if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
    turn.current = undefined
  }, [])
  useEffect(() => {
    onWork(busy)
    return () => onWork(false)
  }, [busy, onWork])
  useKeepPage(Boolean(prompt))

  const nameOf = (asset: StudioAsset) => asset.originalName ?? studio.unnamedAsset
  const images = assets.filter(({ mime }) => mime.startsWith('image/'))
  const source = images.find(({ id }) => id === sourceId)
  const choice = model.pick.provider === 'codex' ? model.choice : null
  const blind = Boolean(source && choice && cliModels(model.sources, 'codex')?.find(({ id }) => id === choice.model)?.textOnly)
  const caption = fields.caption.trim()
  const attached = created && fields.assetIds.includes(created.id)

  async function generate(): Promise<void> {
    if (turn.current || !choice || choice.provider === 'openrouter' || !prompt.trim()) return
    const id = crypto.randomUUID()
    turn.current = id
    setRunId(id)
    setBusy(true)
    setProblem(undefined)
    try {
      const result = await window.socialith.generateImage(id, workspaceId, {
        model: choice.model, ...(choice.effort && { effort: choice.effort }), prompt, format: fields.format, sourceId: source?.id ?? null
      }, locale)
      if (turn.current !== id) return
      if (result.status !== 'completed') { setProblem(result.status); return }
      setCreated(result.asset)
      onCreated(result.asset)
    } catch { if (turn.current === id) setProblem('error') }
    finally { if (turn.current === id) { turn.current = undefined; setBusy(false) } }
  }

  return (
    <Card className="min-w-0">
      <details onToggle={(event) => { if (event.currentTarget.open) void model.open() }}>
        <summary className="flex cursor-pointer items-center gap-2 text-section-title"><Sparkles aria-hidden className="size-4" />{t.heading}</summary>
        <div className="mt-3 grid gap-4">
          <p className="text-caption text-text-secondary">{t.hint}</p>
          <StudioModel model={model} busy={busy} />
          {model.ready && model.pick.provider !== 'codex' && <p role="status" className="text-sm text-warning">{t.codexOnly}</p>}
          <div className="grid min-w-0 gap-1 text-label">
            <label htmlFor={`${fieldPrefix}-source`}>{t.startFrom}</label>
            <NativeSelect id={`${fieldPrefix}-source`} value={source?.id ?? ''} disabled={disabled || busy} onChange={(event) => setSourceId(event.target.value)}>
              <option value="">{t.newImage}</option>
              {images.map((asset) => <option key={asset.id} value={asset.id}>{nameOf(asset)}</option>)}
            </NativeSelect>
          </div>
          {source && <MediaView key={source.id} workspaceId={workspaceId} asset={source} />}
          {blind && <p className="text-caption text-warning">{studio.ai.textOnly}</p>}
          <div className="grid gap-1">
            <label htmlFor={`${fieldPrefix}-prompt`} className="text-label">{source ? t.change : t.describe}</label>
            <textarea ref={promptField} id={`${fieldPrefix}-prompt`} className={cn(controlClass, 'h-auto min-h-28 resize-y px-3 py-2')} maxLength={MAX_IMAGE_PROMPT_LENGTH}
              value={prompt} disabled={disabled || busy} onChange={(event) => setPrompt(event.target.value)} />
            {/* Only into an empty field: it never replaces what the operator wrote. */}
            {!source && !prompt && (caption || slot) && <Button variant="secondary" className="justify-self-start" disabled={disabled || busy}
              onClick={() => { setPrompt(t.fromDraft(slot?.angle ?? '', caption).slice(0, MAX_IMAGE_PROMPT_LENGTH)); promptField.current?.focus() }}>{t.useDraft}</Button>}
          </div>
          <div className="grid gap-1">
            <p className="text-label">{studio.ai.context}</p>
            <ul className="list-disc space-y-1 break-words pl-5 text-caption text-text-secondary">
              <li>{t.contextPrompt}</li>
              {source && <li>{t.contextImage(nameOf(source))}</li>}
            </ul>
            <p className="text-caption text-text-secondary">{t.quota}</p>
          </div>
          <Button className="justify-self-start" disabled={disabled || busy || !choice || blind || !prompt.trim()} loading={busy} onClick={() => void generate()}>
            {busy ? t.working : source ? t.changeImage : t.create}
          </Button>
          <RunProgress runId={runId} waiting={busy} />
          {problem && problem !== 'cancelled' && <p role="status" className="text-sm">
            {problem === 'invalid_result' ? t.invalid : problem === 'image_too_large' ? t.tooLarge : cliStatus(problem, 'codex')}
          </p>}
          {created && <section aria-label={t.result} className="grid gap-3 border-t pt-4">
            <div role="status">
              <h3 className="text-label">{t.result}</h3>
              <p className="text-caption text-text-secondary">{t.saved(nameOf(created))}</p>
            </div>
            <MediaView key={created.id} workspaceId={workspaceId} asset={created} />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={disabled || attached || fields.assetIds.length >= MAX_DRAFT_ASSETS} onClick={() => onAttach(created.id)}>
                {attached ? t.attached : t.attach}
              </Button>
              <Button variant="ghost" disabled={disabled || busy || sourceId === created.id}
                onClick={() => { setSourceId(created.id); setPrompt(''); promptField.current?.focus() }}>{t.changeThis}</Button>
            </div>
            <p className="text-caption text-text-secondary">{t.labelReminder}</p>
          </section>}
        </div>
      </details>
    </Card>
  )
}
