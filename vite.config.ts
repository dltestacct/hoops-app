import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative addresses, so the build works under dltestacct.github.io/hoops-app/.
  base: './',
  build: { chunkSizeWarningLimit: 800 },
  test: { include: ['tests/**/*.test.ts'] },
})
