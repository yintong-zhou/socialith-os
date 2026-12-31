import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { useI18n } from '@/i18n'
import type { LocalProfile } from '../../../../shared/profile'
import { PasswordSection } from './password-section'
import { ProfileForm } from './profile-form'

export function ProfileSection({ profile, onChange }: { profile: LocalProfile; onChange: (profile: LocalProfile) => void }) {
  const { m } = useI18n()
  const labels = m.profile

  return (
    <div className="grid gap-5">
      <Card className="grid gap-4" aria-labelledby="profile-title">
        <div className="flex items-center gap-1">
          <h1 id="profile-title" className="text-section-title">{labels.title}</h1>
          <InfoNote about={labels.title}><p>{m.notes.measure.settings.profile}</p></InfoNote>
        </div>
        <ProfileForm initialName={profile.displayName} submitLabel={labels.save} savingLabel={labels.saving}
          successLabel={labels.saved} onSubmit={(name) => window.socialith.updateProfile(name)} onSaved={onChange} />
      </Card>
      <PasswordSection />
    </div>
  )
}
