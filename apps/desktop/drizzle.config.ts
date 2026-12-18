import { defineConfig } from 'drizzle-kit'

// pnpm db:generate writes a new migration into ./drizzle. Commit it; never edit it after commit (docs/DATABASE.md).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/main/storage/schema.ts',
  out: './drizzle'
})
