import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['out', 'dist', 'node_modules']),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat['recommended-latest'],
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser }
  },
  {
    files: ['src/main/**/*.ts', '*.config.{js,ts}', 'src/**/*.test.ts', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node }
  },
  {
    // Vendored Bklit UI source (shadcn registry). Relaxed only for upstream patterns, so local patches stay small.
    files: ['src/renderer/src/components/charts/**/*.{ts,tsx}'],
    rules: {
      'react-hooks/refs': 'off',
      'no-useless-assignment': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }]
    }
  }
])
