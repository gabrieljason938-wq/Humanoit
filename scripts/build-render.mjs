// Isolated public Render Static Site build for Humanoit (Momentum Human Rig, Apache 2.0).
// Writes only to output/render/ — never touches output/local-epic/ or output/web/.
// Never bundles private Epic MetaHuman or Content Library assets.
import { createHash } from 'node:crypto'
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { build } from 'vite'

const OUT_DIR = 'output/render'
const MHR_TARGET = resolve(OUT_DIR, 'body/momentum.fmr')
const EXPECTED_BYTES = 42592437
const EXPECTED_SHA256 = 'b584baefddb3e20e293329398f0d48749d9733900e2080cacdb0b72e6a4e5336'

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

async function stageMomentumArchive() {
  mkdirSync(dirname(MHR_TARGET), { recursive: true })
  const url = process.env.MOMENTUM_FMR_URL?.trim()
  const localPath = [process.env.HUMANOIT_MOMENTUM_FMR?.trim(), 'public/body/momentum.fmr'].find(
    p => p && existsSync(p)
  )

  if (localPath) {
    console.log(`Staging verified MHR archive from ${localPath}…`)
    verifyMhr(localPath)
    copyFileSync(localPath, MHR_TARGET)
    verifyMhr(MHR_TARGET)
    return
  }

  if (url) {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') {
      throw new Error('MOMENTUM_FMR_URL must use https://.')
    }
    console.log(`Downloading MHR v1.2.2 archive from ${parsed.origin}${parsed.pathname}…`)
    const res = await fetch(parsed, { redirect: 'follow', signal: AbortSignal.timeout(120000) })
    if (!res.ok || !res.body) {
      throw new Error(`Failed to download momentum.fmr (HTTP ${res.status}).`)
    }
    const tmp = MHR_TARGET + '.part'
    try {
      await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp))
      verifyMhr(tmp)
      renameSync(tmp, MHR_TARGET)
    } catch (err) {
      rmSync(tmp, { force: true })
      throw err
    }
    return
  }

  throw new Error(
    'Missing momentum.fmr. Set MOMENTUM_FMR_URL to an HTTPS URL hosting the Apache 2.0 MHR v1.2.2 momentum.fmr archive (or set HUMANOIT_MOMENTUM_FMR for a local verification build).'
  )
}

process.env.HUMANOIT_DEFAULT_ENGINE = 'momentum'
process.env.HUMANOIT_EDITOR_ORIGIN = ''

await build({
  mode: 'web',
  build: { outDir: OUT_DIR, emptyOutDir: true, copyPublicDir: false },
})

await stageMomentumArchive()

for (const notice of ['body/LICENSE.txt', 'body/NOTICE.txt', 'licenses/index.html']) {
  if (!existsSync(resolve(OUT_DIR, notice))) {
    throw new Error(`Required license/notice file missing from ${OUT_DIR}: ${notice}`)
  }
}

console.log(`Render public build (Momentum Apache 2.0) ready at ${OUT_DIR}/`)
