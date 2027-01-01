import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// A self-contained local build. Never inherit a web preview's backend or analytics.
export default defineConfig({
  root: 'ios',
  publicDir: false,
  envDir: false,
  envPrefix: 'TALLY_IOS_',
  build: {
    outDir: '../dist-ios',
    emptyOutDir: true,
    target: 'safari16.4',
  },
  plugins: [
    react(),
    {
      name: 'tally-ios-resources',
      generateBundle() {
        for (const [fileName, path] of Object.entries({
          'theme-init.js': 'public/theme-init.js',
          'DM-Sans-LICENSE.txt': 'node_modules/@fontsource-variable/dm-sans/LICENSE',
          'DM-Serif-Display-LICENSE.txt': 'node_modules/@fontsource/dm-serif-display/LICENSE',
        })) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync(path) })
        }
      },
    },
  ],
})
