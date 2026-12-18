import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Teach tailwind-merge the brand type scale and radii, otherwise `text-kpi` and `text-text` collide as colors.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['kpi', 'page-title', 'section-title', 'card-title', 'body', 'label', 'caption'],
      radius: ['input', 'button', 'card', 'dialog']
    }
  }
})

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
