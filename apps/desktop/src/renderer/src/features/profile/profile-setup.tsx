import { Logo } from '@/components/brand/logo'
import { Card } from '@/components/ui/card'
import { useI18n } from '@/i18n'
import type { LocalProfile } from '../../../../shared/profile'
import { ProfileForm } from './profile-form'

/** Mandatory first-run page: rendered instead of the app shell until a local profile exists. */
export function ProfileSetup({ onCreated }: { onCreated: (profile: LocalProfile) => void }) {
  const { m } = useI18n()
  const labels = m.profile

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-8">
      <Card className="grid w-full max-w-md gap-5" aria-labelledby="profile-setup-title">
        <Logo />
        <div className="grid gap-2">
          <h1 id="profile-setup-title" className="text-page-title">{labels.setupTitle}</h1>
          <p className="text-sm text-text-secondary">{labels.setupBody}</p>
        </div>
        <ProfileForm autoFocus submitLabel={labels.create} savingLabel={labels.creating}
          onSubmit={(name) => window.socialith.createProfile(name)} onSaved={onCreated} />
      </Card>
    </main>
  )
}
