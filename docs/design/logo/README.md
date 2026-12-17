# SocialithOS — Logo kit (concept, v0.3)

The symbol is a concept: validate originality, optical balance and final vector artwork before public release.
The wordmark is Geist SemiBold (SIL Open Font License) converted to outlines, tracking -0.035em. No font is needed to use these files.

## Which file to use

| Need | File |
| ---- | ---- |
| Logo on dark backgrounds (default) | `svg/socialithos-lockup-on-dark.svg` |
| Logo on light backgrounds | `svg/socialithos-lockup-on-light.svg` |
| One-color logo, dark backgrounds | `svg/socialithos-lockup-mono-on-dark.svg` |
| One-color logo, light backgrounds | `svg/socialithos-lockup-mono-on-light.svg` |
| Marketing only (Iris → Indigo gradient, proposed) | `svg/socialithos-lockup-gradient-on-dark.svg` |
| Symbol alone (avatars, small spaces) | `svg/socialithos-symbol-*.svg` |
| App icon for presentations and stores | `svg/socialithos-app-icon.svg`, `png/socialithos-app-icon-1024.png` |
| Website favicon | `favicon/` (see snippet below) |

PNG files are exported with a transparent background: lockups at 800 and 2400 px wide, symbols at 256 and 1024 px.

## Colors

| Variant | Symbol | Wordmark |
| ------- | ------ | -------- |
| on-dark | Iris `#A78BFA` | Porcelain `#F1F3FA` |
| on-light | `#6541CF` | `#151926` |
| mono-on-dark | `#F1F3FA` | `#F1F3FA` |
| mono-on-light | `#151926` | `#151926` |
| gradient-on-dark | `#C4B5FD` → `#A78BFA` → `#6366F1` | `#F1F3FA` |

## Rules

- `h` = height of the lockup (the symbol's square artboard).
- Clear space: at least `0.5h` on every side.
- Minimum size: symbol 16 px; lockup 120 px wide.
- Do not distort, rotate, recolor, add shadows or glow, or change the casing of "SocialithOS".

## Favicon snippet

```html
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

`favicon.svg` switches between `#6541CF` and `#A78BFA` with the system theme. `icon-192.png` and `icon-512.png` are full-bleed squares for the web app manifest; the symbol sits inside the maskable safe zone.
