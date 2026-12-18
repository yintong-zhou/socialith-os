import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  // A sandboxed preload must be CommonJS (out/preload/index.cjs).
  preload: { build: { rolldownOptions: { output: { format: 'cjs' } } } },
  renderer: {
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
