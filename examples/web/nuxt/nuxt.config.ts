export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  telemetry: false,
  build: { transpile: ['@faehq/core', '@faehq/vue'] },
})
