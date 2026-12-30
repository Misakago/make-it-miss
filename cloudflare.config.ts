import {defineConfig} from 'cf/config'
export default defineConfig({
  worker: {
    name: 'make-it-miss',
    compatibilityDate: '2026-12-30',
    workersDev: true,
    previewUrls: false,
  },
})
