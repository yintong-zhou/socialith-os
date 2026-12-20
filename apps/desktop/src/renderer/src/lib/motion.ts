import { cubicBezier } from 'animejs'

// Brand guide §7: transitions 120–180ms with easing cubic-bezier(.2,.8,.2,1), the same values as tokens.css.
// Avoid AnimatePresence mode="popLayout" and AnimateView: they inject <style> tags, which the production CSP blocks.
export const fade = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.15, ease: [0.2, 0.8, 0.2, 1] as [number, number, number, number] }
}

// anime.js runs one-shot sequences (page entrance, number tweens); Motion keeps the state-driven transitions above.
// Same curve as --ease. anime.js only writes element.style, so the CSP needs no change.
export const animeEase = cubicBezier(0.2, 0.8, 0.2, 1)
export const reducedMotionQuery = '(prefers-reduced-motion: reduce)'
