import { Plus, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useKeepPage } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Input, controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { RunProgress } from '@/features/activity/run-progress'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import {
  isBackgroundMime, MAX_LICENSE_REFERENCE_LENGTH, MAX_RENDER_BODY_LENGTH, MAX_RENDER_HEADLINE_LENGTH, MAX_RENDER_PANELS, MAX_RENDER_TOPIC_LENGTH,
  DEFAULT_RENDER_TEMPLATE, MIN_RENDER_PANELS, RENDER_TEMPLATES, studioRenderInput,
  type RenderTemplate, type StudioRenderInput
} from '../../../../shared/studio-render'
import { MAX_SPOKEN_LENGTH, type ScenePanel } from '../../../../shared/scenes'
import type { StudioAsset } from '../../../../shared/studio'
import { spokenLine, type ReelRecording } from '../../../../shared/voice'
import { AiScenes, type SceneDraft } from './ai-scenes'
import { PlainWriting } from './plain-writing'
import { reads, VoicePanel } from './voice-panel'

type RenderFormProps = {
  format: StudioRenderInput['format']
  disabled: boolean
  rendering: boolean
  replacing: boolean
  assets: StudioAsset[]
  draft: SceneDraft
  /** Resolves to true when the media are attached. */
  onRender: (runId: string, input: StudioRenderInput) => Promise<boolean>
  onScript: (script: string) => void
  /** True while the AI writes, or while what it wrote is neither rendered nor used: opening another draft would lose it. */
  onAiWork: (working: boolean) => void
  aiRunning: boolean
  onAiRunning: (running: boolean) => void
  /** The page holds this one too: another format would drop the texts of a voice that is being paid for. */
  voiceRunning: boolean
  onVoiceRunning: (running: boolean) => void
}

type Panel = Required<ScenePanel> & { id: string }
const emptyPanel = (id: string): Panel => ({ id, headline: '', body: '', spoken: '' })

export function RenderForm({
  format, disabled, rendering, replacing, assets, draft, onRender, onScript, onAiWork, aiRunning, onAiRunning, voiceRunning, onVoiceRunning
}: RenderFormProps) {
  const { m: { studio: { render, reelVoice, scenes: aiText, unnamedAsset }, notes: { create: notes } } } = useI18n()
  const fieldPrefix = useId()
  const [template, setTemplate] = useState<RenderTemplate>(DEFAULT_RENDER_TEMPLATE)
  const [topic, setTopic] = useState('')
  const [backgroundId, setBackgroundId] = useState('')
  const [rightsType, setRightsType] = useState('')
  const [reference, setReference] = useState('')
  /** The last render, also after its end. */
  const [runId, setRunId] = useState<string>()
  const [panels, setPanels] = useState(() => [emptyPanel('first'), emptyPanel('second')])
  const [aiPending, setAiPending] = useState(false)
  /** The AI wrote the text of this form and it is not rendered yet. */
  const [aiFilled, setAiFilled] = useState(false)
  const [voiceOn, setVoiceOn] = useState(false)
  const voice = format === 'reel' && voiceOn
  /** Spoken texts of the AI, or with a paid recording, that are in no draft and no Reel yet. A silent render does not keep them. */
  const [spokenLoose, setSpokenLoose] = useState(false)
  const aiWork = aiPending || aiFilled || voiceRunning || (voice && spokenLoose)
  useEffect(() => {
    onAiWork(aiWork)
    return () => onAiWork(false)
  }, [aiWork, onAiWork])
  const spokenScript = voice ? panels.map(({ spoken }) => spoken.trim()).filter(Boolean).join('\n') : ''
  const filled = Boolean(topic || spokenScript || panels.some(({ headline, body }) => headline || body))
  const [recording, setRecording] = useState<ReelRecording>()
  const texts = panels.map(({ spoken }) => spokenLine(spoken))
  const current = recording && reads(recording, texts) ? recording : undefined
  const locked = disabled || aiRunning || voiceRunning
  useKeepPage(filled)
  const backgrounds = assets.filter(({ origin, aiImage, mime }) => (origin === 'imported' || aiImage) && isBackgroundMime(mime))
  const rights = rightsType === 'licensed' ? { type: rightsType, reference } : { type: rightsType }
  const parsed = studioRenderInput.safeParse({
    format, template, topic, panels: panels.map(({ headline, body }) => ({ headline, body })),
    background: backgroundId ? { assetId: backgroundId, rights } : undefined,
    ...(voice && current && !current.problem && { voiceAssetId: current.assetId })
  })
  const panelName = format === 'reel' ? render.scene : render.slide
  const changePanel = (id: string, field: keyof ScenePanel, value: string) => {
    setPanels((current) => current.map((panel) => panel.id === id ? { ...panel, [field]: value } : panel))
  }

  return (
    <Card className="min-w-0 space-y-3">
      <div className="flex items-center gap-1">
        <h2 className="text-section-title">{render[format]}</h2>
        <InfoNote about={render[format]}><p>{notes.render[format]}</p></InfoNote>
      </div>
      {format === 'reel' && (
        <label className="flex items-start gap-2 text-label">
          <input type="checkbox" role="switch" className="mt-0.5 size-4 shrink-0 accent-primary" checked={voiceOn} disabled={locked}
            aria-describedby={`${fieldPrefix}-voice-hint`} onChange={(event) => setVoiceOn(event.target.checked)} />
          <span className="grid gap-1">
            {render.voice}
            <span id={`${fieldPrefix}-voice-hint`} className="text-caption text-text-muted">{render.voiceHint}</span>
          </span>
        </label>
      )}
      {/* Outside the form, so its fields and buttons are no part of the render request. */}
      <div className="relative">
        <AiScenes draft={draft} format={format} voice={voice} disabled={disabled || voiceRunning} onRunning={onAiRunning} onWork={setAiPending} onScript={onScript}
          current={filled ? { topic, panels: panels.map(({ headline, body, spoken }) => ({ headline, body, ...(voice && { spoken }) })) } : null}
          onFill={(scenes) => {
            setTopic(scenes.topic)
            setPanels(scenes.panels.map((panel) => ({ ...panel, spoken: panel.spoken ?? '', id: crypto.randomUUID() })))
            setAiFilled(true)
            setSpokenLoose(scenes.panels.some(({ spoken }) => spoken))
          }} />
        <div className="absolute top-2.5 right-2"><InfoNote about={aiText.heading[format]}><p>{aiText.hint[format]}</p></InfoNote></div>
      </div>
      <form className="space-y-4" aria-busy={rendering} onSubmit={(event) => {
        event.preventDefault()
        if (!parsed.success || locked) return
        const id = crypto.randomUUID()
        setRunId(id)
        void onRender(id, parsed.data).then((attached) => {
          if (!attached) return
          setAiFilled(false)
          if ('voiceAssetId' in parsed.data) setSpokenLoose(false)
        })
      }}>
        <div className="grid gap-1 text-label">
          <label htmlFor={`${fieldPrefix}-template`}>{render.template}</label>
          <NativeSelect id={`${fieldPrefix}-template`} value={template} disabled={locked}
            onChange={(event) => {
              const selected = RENDER_TEMPLATES.find((id) => id === event.target.value)
              if (selected) setTemplate(selected)
            }}>
            {RENDER_TEMPLATES.map((id) => <option key={id} value={id}>{render.templates[id]}</option>)}
          </NativeSelect>
        </div>
        <div className="grid gap-1 text-label">
          <label htmlFor={`${fieldPrefix}-background`}>{render.background}</label>
          <NativeSelect id={`${fieldPrefix}-background`} value={backgroundId} disabled={locked}
            aria-describedby={`${fieldPrefix}-background-hint`} onChange={(event) => {
              setBackgroundId(event.target.value)
              setRightsType('')
              setReference('')
            }}>
            <option value="">{render.noBackground}</option>
            {backgrounds.map(({ id, originalName }) => <option key={id} value={id}>{originalName || unnamedAsset}</option>)}
          </NativeSelect>
          <p id={`${fieldPrefix}-background-hint`} className="text-caption text-text-muted">{render.backgroundHint}</p>
        </div>
        {backgroundId && (
          <fieldset disabled={locked} className="min-w-0 space-y-3 rounded-input border p-3">
            <legend className="px-1 text-label">{render.backgroundRights}</legend>
            <div className="grid gap-1 text-label">
              <label htmlFor={`${fieldPrefix}-rights`}>{render.rightsDeclaration}</label>
              <NativeSelect id={`${fieldPrefix}-rights`} value={rightsType} required onChange={(event) => setRightsType(event.target.value)}>
                <option value="">{render.chooseRights}</option>
                {backgrounds.find(({ id }) => id === backgroundId)?.aiImage?.onlyAi && <option value="generated">{render.rights.generated}</option>}
                <option value="owned">{render.rights.owned}</option>
                <option value="licensed">{render.rights.licensed}</option>
              </NativeSelect>
            </div>
            {rightsType === 'licensed' && <div className="grid gap-1 text-label">
              <label htmlFor={`${fieldPrefix}-reference`}>{render.licenseReference}</label>
              <Input id={`${fieldPrefix}-reference`} value={reference} required maxLength={MAX_LICENSE_REFERENCE_LENGTH}
                onChange={(event) => setReference(event.target.value)} />
            </div>}
          </fieldset>
        )}
        <div className="grid gap-1 text-label">
          <div className="flex items-center gap-1">
            <label htmlFor={`${fieldPrefix}-topic`}>{render.topic}</label>
            <InfoNote about={render.topic}><p>{notes.topic}</p></InfoNote>
          </div>
          <Input id={`${fieldPrefix}-topic`} value={topic} required maxLength={MAX_RENDER_TOPIC_LENGTH} disabled={locked}
            onChange={(event) => setTopic(event.target.value)} />
        </div>
        {panels.map(({ id, headline, body, spoken }, index) => (
          <fieldset key={id} disabled={locked} className="min-w-0 space-y-2 rounded-input border p-3">
            <legend className="px-1 text-label">{panelName(index + 1)}</legend>
            <div className="grid gap-1 text-label">
              <label htmlFor={`${fieldPrefix}-${id}-headline`}>{render.headline}</label>
              <Input id={`${fieldPrefix}-${id}-headline`} value={headline} required maxLength={MAX_RENDER_HEADLINE_LENGTH}
                onChange={(event) => changePanel(id, 'headline', event.target.value)} />
            </div>
            <PlainWriting quiet label={`${panelName(index + 1)}, ${render.headline}`} text={headline} max={MAX_RENDER_HEADLINE_LENGTH}
              onApply={(text) => changePanel(id, 'headline', text)} />
            <div className="grid gap-1 text-label">
              <label htmlFor={`${fieldPrefix}-${id}-body`}>{render.body}</label>
              <textarea id={`${fieldPrefix}-${id}-body`} className={cn(controlClass, 'h-auto min-h-20 resize-y px-3 py-2')}
                value={body} required maxLength={MAX_RENDER_BODY_LENGTH}
                onChange={(event) => changePanel(id, 'body', event.target.value)} />
            </div>
            <PlainWriting quiet label={`${panelName(index + 1)}, ${render.body}`} text={body} max={MAX_RENDER_BODY_LENGTH}
              onApply={(text) => changePanel(id, 'body', text)} />
            {voice && <>
              <div className="grid gap-1 text-label">
                <label htmlFor={`${fieldPrefix}-${id}-spoken`}>{render.spoken}</label>
                <textarea id={`${fieldPrefix}-${id}-spoken`} className={cn(controlClass, 'h-auto min-h-20 resize-y px-3 py-2')}
                  value={spoken} maxLength={MAX_SPOKEN_LENGTH}
                  onChange={(event) => changePanel(id, 'spoken', event.target.value)} />
              </div>
              <PlainWriting quiet label={`${panelName(index + 1)}, ${render.spoken}`} text={spoken} max={MAX_SPOKEN_LENGTH}
                onApply={(text) => changePanel(id, 'spoken', text)} />
            </>}
            {panels.length > MIN_RENDER_PANELS && (
              <Button type="button" variant="ghost" onClick={() => setPanels((current) => current.filter((panel) => panel.id !== id))}>
                <X aria-hidden />{render.removePanel(panelName(index + 1))}
              </Button>
            )}
          </fieldset>
        ))}
        {voice && <VoicePanel workspaceId={draft.workspaceId} texts={texts} disabled={disabled || aiRunning} recording={recording}
          onRunning={onVoiceRunning} onRecording={(created) => {
            // A new take that no Reel can use does not replace one that works.
            setRecording((now) => created.problem && now && !now.problem && reads(now, created.texts) ? now : created)
            setSpokenLoose(true)
          }} />}
        {/* Never silent by surprise: the voice is paid for. */}
        {voice && <p role="status" className="text-sm">
          {current?.problem ? reelVoice.silent : current ? reelVoice.willSpeak(current.voiceName) : recording ? reelVoice.changed : reelVoice.silent}
        </p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={locked || panels.length >= MAX_RENDER_PANELS[format]}
            onClick={() => {
              const next = emptyPanel(crypto.randomUUID())
              setPanels((current) => [...current, next])
            }}>
            <Plus aria-hidden />{format === 'reel' ? render.addScene : render.addSlide}
          </Button>
          {voice && (
            <Button type="button" variant="secondary" disabled={locked || !spokenScript} onClick={() => { onScript(spokenScript); setSpokenLoose(false) }}>
              {draft.fields.script.trim() ? aiText.replaceScript : aiText.useScript}
            </Button>
          )}
          <Button type="submit" disabled={locked || !parsed.success} loading={rendering}>
            {rendering ? render.rendering : replacing ? render.replace : render.generate}
          </Button>
        </div>
      </form>
      {/* Outside the form: `aria-busy` there can keep its updates from being read out. */}
      <RunProgress runId={runId} />
    </Card>
  )
}
