// Generate authentic WebP thumbnails for every Momentum Human Rig preset
// directly from the live Three.js viewport inside Humanoit.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { momentumPresets } from '../src/body/presets.js'

const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find(Boolean)

const FMR_PATH = join(homedir(), 'Humanoit', 'PrivateAssets', 'Epic', 'Addons', 'body', 'momentum.fmr')
const OUT_DIR = join(process.cwd(), 'public', 'thumbs', 'momentum')

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const fmrBytes = await readFile(FMR_PATH)
  console.log(`Loaded local momentum.fmr (${fmrBytes.length.toLocaleString()} bytes)`)

  const vite = await createServer({
    mode: 'web',
    logLevel: 'warn',
    server: { port: 5859, strictPort: true, host: '127.0.0.1' },
    plugins: [
      {
        name: 'local-mhr-thumb-serve',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url?.split('?')[0] === '/body/momentum.fmr') {
              res.writeHead(200, {
                'Content-Type': 'application/octet-stream',
                'Content-Length': String(fmrBytes.length),
                'Cache-Control': 'no-store',
              })
              res.end(req.method === 'HEAD' ? undefined : fmrBytes)
              return
            }
            next()
          })
        },
      },
    ],
  })
  await vite.listen()
  const url = 'http://127.0.0.1:5859/editor.html?engine=momentum&preset=neutral'
  console.log(`Vite dev server listening at ${url}`)

  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  })

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    page.on('console', msg => {
      if (msg.type() === 'error') console.error('[console.error]', msg.text())
    })
    page.on('pageerror', err => console.error('[pageerror]', err.message))

    console.log('Opening editor…')
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true', null, { timeout: 120000 })
    console.log('Editor ready!')

    // Open Presets gallery tab if not already open
    const presetsTab = page.locator('nav.library-rail button[data-id="Presets"]')
    if (await presetsTab.count()) await presetsTab.click()
    await page.waitForTimeout(800)

    for (const preset of momentumPresets) {
      console.log(`Capturing ${preset.id} (${preset.name})…`)
      const card = page.locator(`button.preset[data-key="${preset.id}"]`)
      if ((await card.count()) === 0) {
        throw new Error(`Preset card not found in gallery: ${preset.id}`)
      }
      await card.click()
      // Wait for busy overlay to clear and WebGL frames to render
      await page.waitForFunction(
        () => {
          const busy = document.querySelector('.busy')
          return !busy || busy.hidden
        },
        null,
        { timeout: 60000 }
      )
      // Zoom out slightly so the full body from crown to feet fits comfortably in the square crop
      const canvasBox = await page.locator('#view canvas').boundingBox()
      if (canvasBox) {
        await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2)
        await page.mouse.wheel(0, 320)
        await page.mouse.wheel(0, 320)
      }
      await page.waitForTimeout(900)
      await page.evaluate(
        () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
      )

      // Capture live WebGL canvas + studio background edge-to-edge as crisp 320x320 WebP
      const dataUrl = await page.evaluate(() => {
        const canvas = document.querySelector('#view canvas')
        if (!canvas) throw new Error('WebGL canvas not found')
        const w = canvas.width
        const h = canvas.height
        const side = Math.min(w, h)
        const sx = Math.max(0, Math.floor((w - side) / 2))
        const sy = Math.max(0, Math.floor((h - side) / 2))
        const out = document.createElement('canvas')
        out.width = 320
        out.height = 320
        const ctx = out.getContext('2d')
        const grad = ctx.createRadialGradient(160, 145, 20, 160, 160, 230)
        grad.addColorStop(0, '#2a2d36')
        grad.addColorStop(1, '#15171c')
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, 320, 320)
        ctx.drawImage(canvas, sx, sy, side, side, 0, 0, 320, 320)
        return out.toDataURL('image/webp', 0.9)
      })

      const base64 = dataUrl.replace(/^data:image\/webp;base64,/, '')
      const outPath = join(OUT_DIR, `${preset.id}.webp`)
      await writeFile(outPath, Buffer.from(base64, 'base64'))
      console.log(`  Saved ${preset.id}.webp (${Math.round((base64.length * 3) / 4 / 1024)} KB)`)
    }
  } finally {
    await browser.close()
    await vite.close()
  }
  console.log('All 8 authentic MHR thumbnails generated!')
}

main().catch(err => {
  console.error(err)
  process.exitCode = 1
})
