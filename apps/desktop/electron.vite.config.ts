import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  // A sandboxed preload must be CommonJS (out/preload/index.cjs).
  preload: {
    build: {
      rolldownOptions: {
        // The app page and the confirmation window (ADR 0008) each have their own preload.
        input: {
          index: resolve(import.meta.dirname, 'src/preload/index.ts'),
          confirm: resolve(import.meta.dirname, 'src/preload/confirm.ts')
        },
        output: { format: 'cjs' }
      }
    }
  },
  renderer: {
    build: {
      rolldownOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/renderer/index.html'),
          confirm: resolve(import.meta.dirname, 'src/renderer/confirm.html')
        }
      }
    },
    resolve: {
      alias: { '@': resolve(import.meta.dirname, 'src/renderer/src') }
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        // Vite injects CSS as <style> tags in dev only. The CSP in index.html is the production policy.
        name: 'dev-csp-inline-styles',
        apply: 'serve',
        transformIndexHtml: (html) => html.replace("style-src 'self';", "style-src 'self' 'unsafe-inline';")
      }
    ]
  }
})
