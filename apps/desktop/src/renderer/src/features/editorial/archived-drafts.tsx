import { ArchiveRestore } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { intlLocale, useI18n } from '@/i18n'
import type { StudioDraft } from '../../../../shared/studio'

/** Drafts that the operator or an MCP client archived. Closed until the operator wants one back. */
export function ArchivedDrafts({ drafts, timeZone, busyId, onRestore }: {
  drafts: StudioDraft[]; timeZone: string
  /** The draft being exported or restored. */
  busyId: string | undefined
  onRestore: (draftId: string) => void
}) {
  const { locale, m: { editorial, studio } } = useI18n()
  const date = new Intl.DateTimeFormat(intlLocale[locale], { timeZone, dateStyle: 'medium' })
  return (
    <Card>
      <details>
        <summary className="cursor-pointer text-section-title">{editorial.archived(drafts.length)}</summary>
        <p className="mt-2 max-w-prose text-text-secondary">{editorial.archivedHint}</p>
        <ul className="mt-2 divide-y">
          {drafts.map(({ id, version, archivedAt }) => {
            const caption = version.caption.trim().split('\n')[0] || studio.untitled
            const loading = busyId === id
            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 max-w-full">
                  <p className="truncate font-medium">{caption}</p>
                  <p className="text-caption text-text-muted">
                    {studio.version(version.number)}{archivedAt && <> · {editorial.archivedOn(date.format(Date.parse(archivedAt)))}</>}
                  </p>
                </div>
                <Button variant="secondary" aria-label={editorial.restoreDraft(caption)} disabled={busyId !== undefined} loading={loading}
                  onClick={() => onRestore(id)}>{!loading && <ArchiveRestore aria-hidden />}{editorial.restore}</Button>
              </li>
            )
          })}
        </ul>
      </details>
    </Card>
  )
}
