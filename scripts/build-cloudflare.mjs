// Cross-platform public Cloudflare Workers Static Assets build.
// Strictly forces Momentum (Apache 2.0) and writes only to output/web/,
// keeping local private Epic builds (output/local-epic/) completely isolated.
import { copyFileSync } from 'node:fs'
import { build } from 'vite'

process.env.HUMANOIT_DEFAULT_ENGINE = 'momentum'
await build({
  mode: 'web',
  build: { outDir: 'output/web', emptyOutDir: true, copyPublicDir: false },
})
copyFileSync('cloudflare/_headers', 'output/web/_headers')
console.log('Cloudflare public build (Momentum Apache 2.0) ready at output/web/')
