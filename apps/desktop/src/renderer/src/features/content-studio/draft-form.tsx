import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { AiFields } from './ai-fields'
import type { PlanSlot } from '../../../../shared/plan'
import type { ResearchReference } from '../../../../shared/research'
import { BeatSheet } from './beat-sheet'
import { CaptionChecks } from './caption-checks'
import { HookChecks } from './hook-checks'
import { PlainWriting } from './plain-writing'
import { WritingChecks } from './writing-checks'
import { MAX_CAPTION_LENGTH, PLATFORM_FORMATS, PLATFORMS, MAX_SCRIPT_LENGTH, type DraftFields, type StudioError, type StudioTemplate } from '../../../../shared/studio'

type DraftFormProps = {
  workspaceId: string
  fields: DraftFields
  imageIds: string[]
  idea: ResearchReference | undefined
  slot: PlanSlot | undefined
  onChange: (fields: DraftFields) => void
  onAiWork: (working: boolean) => void
  templates: StudioTemplate[]
  onSaveTemplate: (name: string) => Promise<boolean>
  readOnly: boolean
  disabled: boolean
  /** While the AI writes scenes: another format would end the run. */
  formatLocked: boolean
  error?: StudioError
}

export function DraftForm({ workspaceId, fields, imageIds, idea, slot, onChange, onAiWork, templates, onSaveTemplate, readOnly, disabled, formatLocked, error }: DraftFormProps) {
  const { m: { studio } } = useI18n()
  const [name, setName] = useState('')
  const canSaveTemplate = Boolean(name.trim() && (fields.caption.trim() || fields.script.trim() || fields.format))
  const textareaClass = cn(controlClass, 'h-auto min-h-32 resize-y px-3 py-2')
  const formats = PLATFORM_FORMATS[fields.platform]

  return (
    <Card className="min-w-0 space-y-5">
      {!readOnly && templates.length > 0 && (
        <label className="grid gap-1 text-label">
          {studio.template}
          <NativeSelect value="" disabled={disabled || formatLocked} onChange={(event) => {
            const template = templates.find(({ id }) => id === event.target.value)
            if (template) onChange({ ...fields, caption: template.caption, script: template.script, format: template.format })
          }}>
            <option value="">{studio.chooseTemplate}</option>
            {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
          </NativeSelect>
        </label>
      )}
      <div className="grid gap-4 @xs:grid-cols-2">
        <label className="grid gap-1 text-label">
          {studio.platform}
          <NativeSelect value={fields.platform} disabled={disabled || readOnly || formatLocked} onChange={(event) => {
            const platform = PLATFORMS.find((option) => option === event.target.value)
            if (!platform) return
            const format = fields.format && PLATFORM_FORMATS[platform].includes(fields.format) ? fields.format : null
            onChange({ ...fields, platform, format })
          }}>
            {PLATFORMS.map((platform) => <option key={platform} value={platform}>{studio.platforms[platform]}</option>)}
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-label">
          {studio.format}
          <NativeSelect value={fields.format ?? ''} disabled={disabled || readOnly || formatLocked} aria-invalid={error === 'formatRequired'}
            onChange={(event) => onChange({ ...fields, format: formats.find((format) => format === event.target.value) ?? null })}>
            <option value="">{studio.chooseFormat}</option>
            {formats.map((format) => <option key={format} value={format}>{studio.formats[format]}</option>)}
          </NativeSelect>
        </label>
      </div>
      {/* Hidden, not removed: looking at an older version must not end a run. */}
      <div hidden={readOnly}>
        <AiFields workspaceId={workspaceId} fields={fields} imageIds={imageIds} idea={idea} slot={slot} disabled={disabled} onWork={onAiWork}
          onApply={(caption) => onChange({ ...fields, caption })} />
      </div>
      <label className="grid gap-1 text-label">
        <span className="flex justify-between gap-2">{studio.caption}
          <span className="text-caption text-text-muted tabular-nums">{fields.caption.length} / {MAX_CAPTION_LENGTH}</span>
        </span>
        <textarea className={textareaClass} value={fields.caption} maxLength={MAX_CAPTION_LENGTH}
          readOnly={readOnly} disabled={disabled} aria-invalid={error === 'captionRequired'}
          onChange={(event) => onChange({ ...fields, caption: event.target.value })} />
      </label>
      <CaptionChecks caption={fields.caption} />
      <PlainWriting label={studio.caption} text={fields.caption} max={MAX_CAPTION_LENGTH}
        onApply={readOnly || disabled ? undefined : (caption) => onChange({ ...fields, caption })} />
      <WritingChecks label={studio.caption} text={fields.caption} />
      <label className="grid gap-1 text-label">
        {studio.script}
        <textarea className={textareaClass} value={fields.script} maxLength={MAX_SCRIPT_LENGTH}
          readOnly={readOnly} disabled={disabled} onChange={(event) => onChange({ ...fields, script: event.target.value })} />
      </label>
      {fields.format === 'reel' && <HookChecks script={fields.script} />}
      {fields.format === 'reel' && <BeatSheet script={fields.script} />}
      <PlainWriting label={studio.script} text={fields.script} max={MAX_SCRIPT_LENGTH}
        onApply={readOnly || disabled ? undefined : (script) => onChange({ ...fields, script })} />
      <WritingChecks label={studio.script} text={fields.script} />
      {!readOnly && (
        <form className="flex flex-wrap items-end gap-2 border-t pt-4" onSubmit={(event) => {
          event.preventDefault()
          if (canSaveTemplate) void onSaveTemplate(name).then((saved) => { if (saved) setName('') })
        }}>
          <label className="grid min-w-0 flex-1 basis-36 gap-1 text-label">
            {studio.templateName}
            <Input value={name} maxLength={80} disabled={disabled} onChange={(event) => setName(event.target.value)} />
          </label>
          <Button type="submit" variant="secondary" disabled={disabled || !canSaveTemplate}>{studio.saveTemplate}</Button>
        </form>
      )}
    </Card>
  )
}
