// Brand guide §4.3: every text/control pair must stay WCAG AA in both themes. Fails when a token edit breaks it.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) throw new Error(`Missing ${selector} block in tokens.css`)
  const body = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((match) => [match[1], match[2]]))
}

const light = block(':root')
const themes = { light, dark: { ...light, ...block('[data-theme="dark"]') } }

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

function luminance(channels: number[]): number {
  const [r, g, b] = channels.map((value) => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(foreground: number[], background: number[]): number {
  const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

/** Status tint as rendered: the status color at `alpha` over the card surface (§4.1). */
const tint = (status: number[], surface: number[], alpha: number): number[] =>
  status.map((channel, i) => channel * alpha + surface[i]! * (1 - alpha))

const pairs: [string, string, number][] = [
  ['--text', '--bg', 4.5],
  ['--text-secondary', '--bg', 4.5],
  ['--text-muted', '--surface-raised', 4.5],
  ['--primary', '--surface', 4.5],
  ['--on-primary', '--primary', 4.5],
  ['--text', '--primary-soft', 4.5],
  ['--text-secondary', '--surface-raised', 4.5],
  ['--border-control', '--surface', 3]
]

describe.each(Object.entries(themes))('%s theme', (name, tokens) => {
  const color = (token: string): number[] => {
    const value = tokens[token]
    if (!value) throw new Error(`Missing ${token}`)
    return rgb(value)
  }

  it.each(pairs)('%s on %s >= %s:1', (foreground, background, minimum) => {
    expect(contrast(color(foreground), color(background))).toBeGreaterThanOrEqual(minimum)
  })

  it.each(['--success', '--warning', '--danger', '--info'])('%s badge text on its tint >= 4.5:1', (status) => {
    const alpha = name === 'dark' ? 0.12 : 0.08
    const background = tint(color(status), color('--surface'), alpha)
    expect(contrast(color(status), background)).toBeGreaterThanOrEqual(4.5)
  })
})
