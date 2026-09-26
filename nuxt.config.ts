import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxt/eslint', '@nuxthub/core'],
  vite: {
    plugins: [
      tailwindcss(),
    ],
  },
  eslint: {
    config: {
      standalone: false,
    },
  },
  hub: {
    db: {
      dialect: 'postgresql',
      driver: 'postgres-js',
      casing: 'snake_case',
      applyMigrationsDuringBuild: false,
      applyMigrationsDuringDev: false,
    },
  },
  css: ['~/assets/css/main.css'],
})
