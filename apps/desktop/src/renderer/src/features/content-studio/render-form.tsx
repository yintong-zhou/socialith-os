import { Plus, X } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, controlClass } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import {
  MAX_RENDER_BODY_LENGTH, MAX_RENDER_HEADLINE_LENGTH, MAX_RENDER_PANELS, MAX_RENDER_TOPIC_LENGTH,
  MIN_RENDER_PANELS, studioRenderInput, type RenderPanel, type StudioRenderInput
} from '../../../../shared/studio-render'

type RenderFormProps = {
  format: StudioRenderInput['format']
  disabled: boolean
  rendering: boolean
  replacing: boolean
  onRender: (input: StudioRenderInput) => void
}

type Panel = RenderPanel & { id: string }
const emptyPanel = (id: string): Panel => ({ id, headline: '', body: '' })

export function RenderForm({ format, disabled, rendering, replacing, onRender }: RenderFormProps) {
  const { m: { studio: { render } } } = useI18n()
  const fieldPrefix = useId()
  const [topic, setTopic] = useState('')
  const [panels, setPanels] = useState(() => [emptyPanel('first'), emptyPanel('second')])
  const parsed = studioRenderInput.safeParse({
    format, topic, panels: panels.map(({ headline, body }) => ({ headline, body }))
  })
  const panelName = format === 'reel' ? render.scene : render.slide
  const changePanel = (id: string, field: keyof RenderPanel, value: string) => {
    setPanels((current) => current.map((panel) => panel.id === id ? { ...panel, [field]: value } : panel))
  }

  return (
    <Card className="min-w-0 space-y-3">
      <h2 className="text-section-title">{format === 'reel' ? render.reel : render.carousel}</h2>
      <form className="space-y-4" aria-busy={rendering} onSubmit={(event) => {
        event.preventDefault()
        if (parsed.success && !disabled) onRender(parsed.data)
      }}>
        <div className="grid gap-1 text-label">
          <label htmlFor={`${fieldPrefix}-topic`}>{render.topic}</label>
          <Input id={`${fieldPrefix}-topic`} value={topic} required maxLength={MAX_RENDER_TOPIC_LENGTH} disabled={disabled}
            onChange={(event) => setTopic(event.target.value)} />
        </div>
        {panels.map(({ id, headline, body }, index) => (
          <fieldset key={id} disabled={disabled} className="min-w-0 space-y-2 rounded-input border p-3">
            <legend className="px-1 text-label">{panelName(index + 1)}</legend>
            <div className="grid gap-1 text-label">
              <label htmlFor={`${fieldPrefix}-${id}-headline`}>{render.headline}</label>
              <Input id={`${fieldPrefix}-${id}-headline`} value={headline} required maxLength={MAX_RENDER_HEADLINE_LENGTH}
                onChange={(event) => changePanel(id, 'headline', event.target.value)} />
            </div>
            <div className="grid gap-1 text-label">
              <label htmlFor={`${fieldPrefix}-${id}-body`}>{render.body}</label>
              <textarea id={`${fieldPrefix}-${id}-body`} className={cn(controlClass, 'h-auto min-h-20 resize-y px-3 py-2')}
                value={body} required maxLength={MAX_RENDER_BODY_LENGTH}
                onChange={(event) => changePanel(id, 'body', event.target.value)} />
            </div>
            {panels.length > MIN_RENDER_PANELS && (
              <Button type="button" variant="ghost" onClick={() => setPanels((current) => current.filter((panel) => panel.id !== id))}>
                <X aria-hidden />{render.removePanel(panelName(index + 1))}
              </Button>
            )}
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={disabled || panels.length >= MAX_RENDER_PANELS[format]}
            onClick={() => {
              const next = emptyPanel(crypto.randomUUID())
              setPanels((current) => [...current, next])
            }}>
            <Plus aria-hidden />{format === 'reel' ? render.addScene : render.addSlide}
          </Button>
          <Button type="submit" disabled={disabled || !parsed.success} loading={rendering}>
            {rendering ? render.rendering : replacing ? render.replace : render.generate}
          </Button>
        </div>
        {rendering && <p className="sr-only" role="status">{render.rendering}</p>}
      </form>
    </Card>
  )
}
