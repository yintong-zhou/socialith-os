// SECURITY.md T1: the production CSP allows no inline styles. The dev-only plugin in
// electron.vite.config.ts relaxes exactly "style-src 'self';", so that string must stay.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it.each(['./index.html', './confirm.html'])('keeps the production CSP of %s free of inline styles and scripts', (page) => {
  const html = readFileSync(new URL(page, import.meta.url), 'utf8')
  expect(html).toContain("style-src 'self';")
  expect(html).toContain("script-src 'self';")
  expect(html).not.toContain('unsafe-inline')
})
