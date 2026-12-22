import { Eye, EyeOff } from 'lucide-react'
import { useState, type ComponentProps } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'

type PasswordInputProps = Omit<ComponentProps<typeof Input>, 'type' | 'id' | 'value'> & {
  id: string
  value: string
  fieldLabel?: string
}

export function PasswordInput({ id, value, fieldLabel, disabled, onChange, ...input }: PasswordInputProps) {
  const { m } = useI18n()
  const [revealed, setRevealed] = useState(false)
  const visible = revealed && Boolean(value) && !disabled
  const label = visible ? m.lock.hidePassword : m.lock.showPassword
  const Icon = visible ? EyeOff : Eye

  return (
    <div className="relative" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setRevealed(false)
    }}>
      <Input {...input} id={id} type={visible ? 'text' : 'password'} value={value} disabled={disabled}
        className="pr-12" spellCheck={false} autoCapitalize="none" onChange={(event) => {
          if (!value || !event.target.value) setRevealed(false)
          onChange?.(event)
        }} />
      <Button variant="icon" className="absolute top-px right-px size-[38px] disabled:bg-transparent" disabled={disabled || !value}
        aria-controls={id} aria-label={fieldLabel ? `${label} (${fieldLabel})` : label} title={label}
        onClick={() => setRevealed(!visible)}>
        <Icon aria-hidden />
      </Button>
    </div>
  )
}
