import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'

export const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const zones = ['UTC', ...Intl.supportedValuesOf('timeZone')]

export function TimeZoneSelect({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const { m: { editorial } } = useI18n()
  return (
    <label className="grid min-w-0 max-w-full gap-1 text-label">
      {editorial.timeZone}
      <NativeSelect className="min-w-0 max-w-64" value={value} disabled={disabled}
        onChange={(event) => onChange(event.target.value)}>
        {!zones.includes(value) && <option value={value}>{value}</option>}
        {zones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
      </NativeSelect>
    </label>
  )
}
