import { useId } from 'react'
import { InfoNote } from '@/components/ui/info-note'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'

export const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const zones = ['UTC', ...Intl.supportedValuesOf('timeZone')]

export function TimeZoneSelect({ value, onChange, disabled, note }: {
  value: string; onChange: (value: string) => void; disabled?: boolean
  /** What the zone changes, where that is not clear from the field beside it. */
  note?: string
}) {
  const { m: { editorial } } = useI18n()
  const id = useId()
  return (
    <div className="grid min-w-0 max-w-full gap-1 text-label">
      <div className="flex items-center gap-1">
        <label htmlFor={id}>{editorial.timeZone}</label>
        {note && <InfoNote about={editorial.timeZone}><p>{note}</p></InfoNote>}
      </div>
      <NativeSelect id={id} className="min-w-0 max-w-64" value={value} disabled={disabled}
        onChange={(event) => onChange(event.target.value)}>
        {!zones.includes(value) && <option value={value}>{value}</option>}
        {zones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
      </NativeSelect>
    </div>
  )
}
