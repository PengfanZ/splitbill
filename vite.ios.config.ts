import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { liveConfig } from './ios/liveConfig'

const live = liveConfig(process.env)
export default defineConfig({
  root: 'ios',
  publicDir: false,
  envDir: false,
  envPrefix: [],
  define: { __IOS_LIVE__: JSON.stringify(live) },
  build: {
    outDir: '../dist-ios',
    emptyOutDir: true,
    target: 'safari16.4',
  },
  plugins: [
    react(),
    {
      name: 'tally-ios-resources',
      transformIndexHtml(html) {
        return live ? html.replace("connect-src 'self'", "connect-src 'self' " + live.supabaseUrl) : html
      },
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
