import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

const features = join(import.meta.dirname, '../features')
// Dialogs size themselves on the window. Inside them a container variant would read the page behind.
const inDialogs = /(-dialog|slot-fields)\.tsx$/

test('pages adapt to their card or page, not to the window (brand guide §6)', () => {
  const files = readdirSync(features, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx') && !inDialogs.test(file))
  expect(files.length).toBeGreaterThan(20)
  const viewport = files.flatMap((file) =>
    (readFileSync(join(features, file), 'utf8').match(/(?<=[\s"'`])(?:max-)?(?:sm|md|lg|xl|2xl):[\w[-]\S*/g) ?? []).map((name) => `${file}: ${name}`))
  expect(viewport).toEqual([])
})
