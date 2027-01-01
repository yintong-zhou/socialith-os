import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { CONTENT_FORMATS, type ContentFormat } from '../../../../shared/studio'

/** The post type of an idea, which can stay undecided. */
export function PostTypeSelect({ id, value, disabled, onChange }: {
  id?: string; value: ContentFormat | null; disabled: boolean; onChange: (value: ContentFormat | null) => void
}) {
  const { m: { research, studio } } = useI18n()
  return <NativeSelect id={id} value={value ?? ''} disabled={disabled}
    onChange={(event) => onChange(CONTENT_FORMATS.find((format) => format === event.target.value) ?? null)}>
    <option value="">{research.noPostType}</option>
    {CONTENT_FORMATS.map((format) => <option key={format} value={format}>{studio.formats[format]}</option>)}
  </NativeSelect>
}
