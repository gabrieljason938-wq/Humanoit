// Isolated public Vercel Static build for Humanoit (Momentum Human Rig, Apache 2.0).
// Writes only to output/vercel/ — never touches output/local-epic/, output/web/, or output/render/.
// Never bundles private Epic MetaHuman or Content Library assets.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import os from 'node:os'
import { dirname, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import v8 from 'node:v8'
import { build } from 'vite'

const OUT_DIR = 'output/vercel'
const MHR_TARGET = resolve(OUT_DIR, 'body/momentum.fmr')
const DEFAULT_MHR_URL = 'https://github.com/gabrieljason938-wq/Humanoit/releases/download/mhr-v1.2.2/momentum.fmr'
const EXPECTED_BYTES = 42592437
const EXPECTED_SHA256 = 'b584baefddb3e20e293329398f0d48749d9733900e2080cacdb0b72e6a4e5336'

function availableRamMB() {
  let bytes = os.totalmem()
  // Respect Linux container cgroup limits (Vercel, Docker, CI) before sizing V8 heap.
  for (const file of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    if (!existsSync(file)) continue
    const raw = readFileSync(file, 'utf8').trim()
    if (!/^\d+$/.test(raw)) continue
    const limit = Number(raw)
    if (Number.isFinite(limit) && limit > 0 && limit < bytes) bytes = limit
  }
  return Math.floor(bytes / (1024 * 1024))
}

function ensureSafeHeap() {
  const ramMB = availableRamMB()
  const heapLimitMB = Math.round(v8.getHeapStatistics().heap_size_limit / (1024 * 1024))
  // Target 50% of real container RAM, capped at 4096 MB (never blindly request 4 GB on small hosts).
  const targetMB = Math.min(4096, Math.max(2048, Math.floor(ramMB * 0.5)))
  console.log(`Vercel build environment: Node ${process.version}, detected RAM ${ramMB} MB, V8 heap limit ${heapLimitMB} MB.`)

  if (!process.env.HUMANOIT_VERCEL_HEAP_REEXEC && heapLimitMB < targetMB && ramMB >= 6144) {
    console.log(`Re-launching Vercel build with --max-old-space-size=${targetMB} (50% of ${ramMB} MB RAM)…`)
    const self = fileURLToPath(import.meta.url)
    const result = spawnSync(
      process.execPath,
      [`--max-old-space-size=${targetMB}`, self, ...process.argv.slice(2)],
      {
        stdio: 'inherit',
        env: { ...process.env, HUMANOIT_VERCEL_HEAP_REEXEC: '1' },
      }
    )
    process.exit(result.status ?? 1)
  }
}

ensureSafeHeap()

let peakHeap = 0
let peakRss = 0
const memTimer = setInterval(() => {
  const m = process.memoryUsage()
  if (m.heapUsed > peakHeap) peakHeap = m.heapUsed
  if (m.rss > peakRss) peakRss = m.rss
}, 500)
memTimer.unref()

function sha256File(path) {
  const hash = createHash('sha256')
  hash.update(readFileSync(path))
  return hash.digest('hex')
}

function verifyMhr(path) {
  const size = statSync(path).size
  if (size !== EXPECTED_BYTES) {
    throw new Error(`Unexpected momentum.fmr size: got ${size} bytes, expected ${EXPECTED_BYTES} bytes.`)
  }
  const digest = sha256File(path)
  if (digest !== EXPECTED_SHA256) {
    throw new Error(`momentum.fmr SHA-256 mismatch: got ${digest}, expected ${EXPECTED_SHA256}.`)
  }
}

async function resolveMomentumArchive() {
  const localPath = [process.env.HUMANOIT_MOMENTUM_FMR?.trim(), 'public/body/momentum.fmr'].find(
    p => p && existsSync(p)
  )
  if (localPath) {
    console.log(`Verifying local MHR archive ${localPath}…`)
    verifyMhr(localPath)
    return { path: localPath, cleanup: null }
  }

  const url = process.env.MOMENTUM_FMR_URL?.trim() || DEFAULT_MHR_URL
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:') {
    throw new Error('MOMENTUM_FMR_URL must use https://.')
  }
  console.log(`Downloading MHR v1.2.2 archive from ${parsed.origin}${parsed.pathname}…`)
  const res = await fetch(parsed, { redirect: 'follow', signal: AbortSignal.timeout(120000) })
  if (!res.ok || !res.body) {
    throw new Error(
      `Failed to download momentum.fmr from ${parsed.href} (HTTP ${res.status}). ` +
        `Publish the Apache 2.0 momentum.fmr (42,592,437 bytes) at GitHub Release tag mhr-v1.2.2 ` +
        `or set MOMENTUM_FMR_URL in Vercel Project Settings -> Environment Variables.`
    )
  }
  const tmp = resolve(os.tmpdir(), `humanoit-mhr-${process.pid}.fmr.part`)
  try {
    await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp))
    verifyMhr(tmp)
    return { path: tmp, cleanup: tmp }
  } catch (err) {
    rmSync(tmp, { force: true })
    throw err
  }
}

process.env.HUMANOIT_DEFAULT_ENGINE = 'momentum'
process.env.HUMANOIT_EDITOR_ORIGIN = ''

// Validate/download the MHR archive BEFORE Vite runs so missing releases fail in seconds instead of after bundling.
const mhr = await resolveMomentumArchive()
try {
  await build({
    mode: 'web',
    build: {
      outDir: OUT_DIR,
      emptyOutDir: true,
      copyPublicDir: false,
      reportCompressedSize: false,
      sourcemap: false,
      rollupOptions: {
        maxParallelFileOps: 4,
      },
    },
  })

  mkdirSync(dirname(MHR_TARGET), { recursive: true })
  copyFileSync(mhr.path, MHR_TARGET)
  verifyMhr(MHR_TARGET)
} finally {
  if (mhr.cleanup) rmSync(mhr.cleanup, { force: true })
}

for (const notice of ['body/LICENSE.txt', 'body/NOTICE.txt', 'licenses/index.html', 'hair-solver/LICENSE', 'hair-solver/NOTICE.txt']) {
  if (!existsSync(resolve(OUT_DIR, notice))) {
    throw new Error(`Required license/notice file missing from ${OUT_DIR}: ${notice}`)
  }
}

clearInterval(memTimer)
const finalMem = process.memoryUsage()
peakHeap = Math.max(peakHeap, finalMem.heapUsed)
peakRss = Math.max(peakRss, finalMem.rss)
console.log(
  `Vercel public build (Momentum Apache 2.0) ready at ${OUT_DIR}/ (peak heap ${Math.round(peakHeap / 1e6)} MB, peak RSS ${Math.round(peakRss / 1e6)} MB)`
)
