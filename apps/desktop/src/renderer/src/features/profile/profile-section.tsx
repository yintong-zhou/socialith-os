import { Card } from '@/components/ui/card'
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
        <h1 id="profile-title" className="text-xl font-semibold">{labels.title}</h1>
        <ProfileForm initialName={profile.displayName} submitLabel={labels.save} savingLabel={labels.saving}
          successLabel={labels.saved} onSubmit={(name) => window.socialith.updateProfile(name)} onSaved={onChange} />
      </Card>
      <PasswordSection />
    </div>
  )
}
