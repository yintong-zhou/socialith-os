// SECURITY.md T1: the production CSP allows no inline styles. The dev-only plugin in
// electron.vite.config.ts relaxes exactly "style-src 'self';", so that string must stay.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')

it('keeps the production CSP free of inline styles and scripts', () => {
  expect(html).toContain("style-src 'self';")
  expect(html).toContain("script-src 'self';")
  expect(html).not.toContain('unsafe-inline')
})
