// Procedural, MIT-licensed 3D hairstyles for the Momentum Human Rig (MHR v1.2.2).
//
// All hairstyles are generated in world-aligned head space (metres, origin at
// MHR c_head joint 113: +X left, +Y up, +Z forward) and fitted directly to the
// measured MHR cranium bounds (x: ±0.0888, y: +0.023..+0.189, z: -0.090..+0.120).
// Every hairstyle tracks c_head's live joint position, quaternion rotation, and
// scale so hair follows poses, height, and headSize seamlessly with zero clipping.
import * as T from 'three'

export const momentumHairStyles = Object.freeze([
  Object.freeze({ id: 'none', label: 'None' }),
  Object.freeze({ id: 'short-crop', label: 'Short Crop' }),
  Object.freeze({ id: 'side-part', label: 'Side Part' }),
  Object.freeze({ id: 'bob', label: 'Classic Bob' }),
  Object.freeze({ id: 'shoulder-waves', label: 'Shoulder Waves' }),
  Object.freeze({ id: 'ponytail', label: 'Ponytail' }),
  Object.freeze({ id: 'long-straight', label: 'Long Straight' }),
])

export const momentumHairColors = Object.freeze([
  '#19161a',
  '#2d211d',
  '#4a3225',
  '#6e4730',
  '#8c5b3b',
  '#b58756',
  '#d2b184',
  '#c9c5bf',
  '#7d3533',
  '#4c3b5c',
])

const HEAD_JOINT = 113
// ibp[113] is already the inverse rest quaternion of c_head ([-0.5, -0.5, -0.5, 0.5]).
// Multiplying headQuat * BASE_HEAD_INV gives exact world-aligned head delta (identity at rest!).
const BASE_HEAD_INV = new T.Quaternion(-0.5, -0.5, -0.5, 0.5)

// MHR cranium center & semi-axes relative to c_head (113) in metres.
// Derived from measured neutral head slices:
//   head joint = (0, 1.5370, 0.0355)
//   crown = 1.7259 -> +0.1889; back = -0.0544 -> -0.0899; width = ±0.0888
const SCALP_CX = 0.0
const SCALP_CY = 0.095
const SCALP_CZ = 0.002
const SCALP_RX = 0.087
const SCALP_RY = 0.102
const SCALP_RZ = 0.093

// Procedural anisotropic hair-strand color/bump/alpha textures.
let hairTexSet = null
function getHairTextures() {
  if (hairTexSet) return hairTexSet
  const w = 256, h = 256

  const colCanvas = document.createElement('canvas')
  colCanvas.width = w; colCanvas.height = h
  const cCtx = colCanvas.getContext('2d')
  const cImg = cCtx.createImageData(w, h)

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = w; bumpCanvas.height = h
  const bCtx = bumpCanvas.getContext('2d')
  const bImg = bCtx.createImageData(w, h)

  const alphaCanvas = document.createElement('canvas')
  alphaCanvas.width = w; alphaCanvas.height = h
  const aCtx = alphaCanvas.getContext('2d')
  const aImg = aCtx.createImageData(w, h)

  for (let x = 0; x < w; x++) {
    const u = x / (w - 1)
    const s1 = Math.sin(u * Math.PI * 36) * 0.5 + 0.5
    const s2 = Math.sin(u * Math.PI * 94 + Math.sin(u * 19) * 2.2) * 0.5 + 0.5
    const s3 = Math.sin(u * Math.PI * 180 + Math.cos(u * 37) * 1.4) * 0.5 + 0.5
    const streak = 0.55 * s1 + 0.30 * s2 + 0.15 * s3
    const edgeSoft = Math.min(1, Math.min(u, 1 - u) * 7.5)
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1) // 0 = root, 1 = tip
      const rootDark = 0.70 + 0.30 * Math.min(1, v * 4.5)
      const val = Math.round((0.72 + 0.34 * streak) * rootDark * 255)
      const bVal = Math.round(streak * 255)
      // Gentle wispy strand tips near v -> 1
      const tipCut = 0.80 + 0.19 * s2
      const tipAlpha = v < tipCut ? 1 : Math.max(0, 1 - (v - tipCut) / 0.12)
      const aVal = Math.round(Math.min(1, edgeSoft * (0.35 + 0.65 * streak) * 1.45) * tipAlpha * 255)
      const i = (y * w + x) * 4
      cImg.data[i] = cImg.data[i + 1] = cImg.data[i + 2] = Math.min(255, val)
      cImg.data[i + 3] = 255
      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bVal
      bImg.data[i + 3] = 255
      aImg.data[i] = aImg.data[i + 1] = aImg.data[i + 2] = aVal
      aImg.data[i + 3] = 255
    }
  }
  cCtx.putImageData(cImg, 0, 0)
  bCtx.putImageData(bImg, 0, 0)
  aCtx.putImageData(aImg, 0, 0)

  const map = new T.CanvasTexture(colCanvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.RepeatWrapping
  const bumpMap = new T.CanvasTexture(bumpCanvas)
  bumpMap.wrapS = T.RepeatWrapping
  const alphaMap = new T.CanvasTexture(alphaCanvas)
  hairTexSet = { map, bumpMap, alphaMap }
  return hairTexSet
}

function makeHairMaterial(color, solidCap = false) {
  const tex = getHairTextures()
  return new T.MeshPhysicalMaterial({
    color: new T.Color(color),
    map: tex.map,
    bumpMap: tex.bumpMap,
    bumpScale: 0.0016,
    alphaMap: solidCap ? null : tex.alphaMap,
    alphaTest: solidCap ? 0 : 0.18,
    roughness: 0.60,
    metalness: 0.0,
    sheen: 0.36,
    sheenRoughness: 0.56,
    sheenColor: new T.Color(color).lerp(new T.Color('#fff1e6'), 0.28),
    side: T.DoubleSide,
  })
}

function scalpPoint(theta, phi, lift = 0.006) {
  // phi: 0 at crown (+Y), PI/2 at equator, PI at base
  // theta: 0 at +Z (front/forehead), PI/2 left ear, PI back, -PI/2 right ear
  const sp = Math.sin(phi), cp = Math.cos(phi)
  const st = Math.sin(theta), ct = Math.cos(theta)
  return new T.Vector3(
    SCALP_CX + (SCALP_RX + lift) * sp * st,
    SCALP_CY + (SCALP_RY + lift) * cp,
    SCALP_CZ + (SCALP_RZ + lift) * sp * ct
  )
}

// Smooth tapered volumetric ribbon along a 3D spine curve.
function addRibbon(buckets, spine, halfWidths, uScale = 1, twist = 0) {
  const n = spine.length
  if (n < 2) return
  const baseIdx = buckets.pos.length / 3
  const side = new T.Vector3()
  const tan = new T.Vector3()
  const out = new T.Vector3()

  for (let i = 0; i < n; i++) {
    const p = spine[i]
    if (i === 0) tan.subVectors(spine[1], p)
    else if (i === n - 1) tan.subVectors(p, spine[i - 1])
    else tan.subVectors(spine[i + 1], spine[i - 1])
    tan.normalize()

    // Outward vector away from central Y axis through scalp
    out.set(p.x - SCALP_CX, (p.y - SCALP_CY) * 0.45, p.z - SCALP_CZ)
    if (out.lengthSq() < 1e-6) out.set(0, 0, 1)
    out.normalize()

    side.crossVectors(tan, out)
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
    side.normalize()
    if (twist) side.applyAxisAngle(tan, twist * (i / (n - 1)))

    const w = halfWidths[i]
    const v = i / (n - 1)
    // Add slight curved 3-vertex cross section for natural ribbon volume
    for (let k = -1; k <= 1; k++) {
      const arch = k === 0 ? w * 0.22 : 0
      buckets.pos.push(
        p.x + side.x * w * k + out.x * arch,
        p.y + side.y * w * k + out.y * arch,
        p.z + side.z * w * k + out.z * arch
      )
      buckets.uv.push((k * 0.5 + 0.5) * uScale, v)
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const r0 = baseIdx + i * 3
    const r1 = r0 + 3
    buckets.idx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1)
    buckets.idx.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1)
  }
}

function buildBucketMesh(buckets, mat, name) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(buckets.pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(buckets.uv, 2))
  geo.setIndex(buckets.idx)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, mat)
  mesh.name = name
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

// Smooth scalp base cap covering the upper cranium cleanly so no bald skin peeks through.
function buildScalpCap(frontCutPhi = 0.68, backCutPhi = 1.98, sideCutPhi = 1.56, lift = 0.0055, mat) {
  const segU = 40
  const segV = 18
  const pos = []
  const uv = []
  const idx = []

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const theta = u * Math.PI * 2 - Math.PI // -PI..PI, 0 = front
      const frontW = Math.max(0, Math.cos(theta))
      const backW = Math.max(0, -Math.cos(theta))
      const sideW = Math.abs(Math.sin(theta))
      const maxPhi = frontCutPhi * frontW * frontW +
        backCutPhi * backW * backW +
        sideCutPhi * sideW * sideW
      const phi = v * maxPhi
      // Soft crown fullness lift
      const p = scalpPoint(theta, phi, lift + 0.004 * Math.sin(v * Math.PI) * (0.6 + 0.4 * frontW))
      pos.push(p.x, p.y, p.z)
      uv.push(u * 4, v)
    }
  }
  const stride = segU + 1
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu
      const b = a + 1
      const c = a + stride
      const d = c + 1
      idx.push(a, c, b, b, c, d)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, mat)
  mesh.name = 'Hair base'
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function smoothHair(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function buildShortCrop(group, color) {
  // Hair cap sits snug right above the skull with natural smooth forehead hairline
  const capMat = makeHairMaterial(color, true)
  const strandMat = makeHairMaterial(color, false)
  group.add(buildScalpCap(0.92, 2.02, 1.50, 0.008, capMat))

  const b = { pos: [], uv: [], idx: [] }
  // Textured layered short locks hugging the cranium with smooth temple taper
  const count = 60
  for (let i = 0; i < count; i++) {
    const f = i / count
    const theta = f * Math.PI * 2 - Math.PI
    const c = Math.cos(theta)
    const frontBlend = smoothHair(-0.1, 0.75, c)
    const backBlend = smoothHair(-0.2, -0.85, c)
    const startPhi = 0.14 + 0.04 * (i % 3) * (1 - frontBlend)
    const endPhi = 1.42 * (1 - frontBlend - backBlend) + 0.90 * frontBlend + 1.92 * backBlend
    const segs = 8
    const spine = []
    const ws = []
    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      const phi = startPhi + (endPhi - startPhi) * t
      const sweep = 0.08 * frontBlend * t + 0.04 * (1 - frontBlend) * Math.sin(t * Math.PI)
      const tipTuck = Math.sin(t * Math.PI)
      const lift = (0.009 + 0.003 * frontBlend) * tipTuck + 0.005 * (1 - t * 0.45)
      spine.push(scalpPoint(theta + sweep, phi, lift))
      ws.push(0.019 * (0.90 + 0.22 * tipTuck) * (1 - 0.36 * t * t))
    }
    addRibbon(b, spine, ws)
  }
  group.add(buildBucketMesh(b, strandMat, 'Short crop strands'))
  return [capMat, strandMat]
}

function buildSidePart(group, color) {
  const capMat = makeHairMaterial(color, true)
  const strandMat = makeHairMaterial(color, false)
  group.add(buildScalpCap(0.92, 2.04, 1.50, 0.008, capMat))

  const b = { pos: [], uv: [], idx: [] }
  const count = 60
  for (let i = 0; i < count; i++) {
    const f = i / count
    const theta = f * Math.PI * 2 - Math.PI
    const c = Math.cos(theta)
    const frontBlend = smoothHair(-0.15, 0.70, c)
    const backBlend = smoothHair(-0.2, -0.85, c)
    const sweepSide = theta > -0.45 ? 1 : -1
    const startPhi = 0.14 + 0.04 * (i % 3) * (1 - frontBlend)
    const endPhi = 1.44 * (1 - frontBlend - backBlend) + 0.92 * frontBlend + 1.94 * backBlend
    const segs = 8
    const spine = []
    const ws = []
    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      const phi = startPhi + (endPhi - startPhi) * t
      const sweep = sweepSide * 0.24 * frontBlend * t + 0.04 * (1 - frontBlend) * Math.sin(t * Math.PI)
      const tipTuck = Math.sin(t * Math.PI)
      const puff = (0.010 + 0.004 * frontBlend) * tipTuck + 0.005 * (1 - t * 0.4)
      spine.push(scalpPoint(theta + sweep, phi, puff))
      ws.push(0.020 * (0.9 + 0.22 * tipTuck) * (1 - 0.36 * t * t))
    }
    addRibbon(b, spine, ws)
  }
  group.add(buildBucketMesh(b, strandMat, 'Side part strands'))
  return [capMat, strandMat]
}

function buildDrapedHair(group, color, { length = 0.21, waveAmp = 0.006, waveFreq = 2.0, flare = 0.024, bangs = true, name = 'Hair strands' }) {
  const capMat = makeHairMaterial(color, true)
  const strandMat = makeHairMaterial(color, false)
  group.add(buildScalpCap(0.86, 2.12, 1.66, 0.012, capMat))

  const b = { pos: [], uv: [], idx: [] }
  // Wrap around sides and back (leaving face open across front forehead/cheeks!)
  const strands = 46
  for (let i = 0; i < strands; i++) {
    const u = i / (strands - 1)
    // Angle range from right temple (~ -0.58) around the back to left temple (~ +0.58)
    const theta = 0.56 + u * (Math.PI * 2 - 1.12)
    const normT = theta > Math.PI ? theta - Math.PI * 2 : theta
    const absT = Math.abs(normT) // 0.56 = face frame, PI = back center
    const isFraming = absT < 1.15
    const segs = 14
    const spine = []
    const ws = []
    const phase = i * 0.73

    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      if (t <= 0.34) {
        const k = t / 0.34
        const phi = 0.14 + k * 1.24
        const lift = 0.011 + 0.014 * Math.sin(k * Math.PI * 0.85)
        spine.push(scalpPoint(theta, phi, lift))
      } else {
        const k = (t - 0.34) / 0.66
        const basePt = scalpPoint(theta, 1.38, 0.017)
        const wave = waveAmp * Math.sin(k * Math.PI * waveFreq + phase)
        // Slight outward flare over shoulders/collarbones + inward tip curve for bob
        const spread = flare * Math.pow(k, 1.15) - (length < 0.16 ? 0.022 * Math.pow(k, 2.4) : 0)
        // Tuck side locks slightly forward to frame jawline gracefully
        const fwdTuck = isFraming ? 0.022 * Math.sin(k * Math.PI * 0.7) : -0.012 * k
        const radX = Math.sin(theta)
        const radZ = Math.cos(theta)
        spine.push(new T.Vector3(
          basePt.x + radX * (spread + wave),
          basePt.y - length * k,
          basePt.z + radZ * (spread + wave) + fwdTuck
        ))
      }
      const wBase = isFraming ? 0.022 : 0.026
      ws.push(wBase * (0.88 + 0.24 * Math.sin(t * Math.PI)) * (1 - 0.32 * Math.pow(t, 2.5)))
    }
    addRibbon(b, spine, ws)
  }

  // Soft wispy parted bangs framing forehead cleanly over scalp hairline
  if (bangs) {
    for (const side of [-1, 1]) {
      for (let j = 0; j < 7; j++) {
        const f = j / 6
        const theta = side * (0.04 + f * 0.54)
        const segs = 8
        const spine = []
        const ws = []
        for (let s = 0; s <= segs; s++) {
          const t = s / segs
          const phi = 0.14 + t * 0.82
          const sweep = side * (0.14 + 0.16 * f) * t
          const lift = 0.016 + 0.012 * Math.sin(t * Math.PI)
          spine.push(scalpPoint(theta + sweep, phi, lift))
          ws.push(0.018 * (1 - 0.38 * t * t))
        }
        addRibbon(b, spine, ws)
      }
    }
  }

  group.add(buildBucketMesh(b, strandMat, name))
  return [capMat, strandMat]
}

function buildPonytail(group, color) {
  const capMat = makeHairMaterial(color, true)
  const strandMat = makeHairMaterial(color, false)
  const tieMat = new T.MeshStandardMaterial({ color: 0x26242b, roughness: 0.68, metalness: 0.05 })
  group.add(buildScalpCap(0.68, 2.04, 1.56, 0.006, capMat))

  // Gather knot / hair tie at back of crown
  const knot = scalpPoint(Math.PI, 1.24, 0.018)
  const tie = new T.Mesh(new T.TorusGeometry(0.018, 0.0065, 10, 20), tieMat)
  tie.position.copy(knot)
  tie.rotation.x = Math.PI * 0.44
  tie.name = 'Hair tie'
  group.add(tie)

  const b = { pos: [], uv: [], idx: [] }
  // Smooth pulled-back crown strands converging into the hair tie
  for (let i = 0; i < 24; i++) {
    const theta = (i / 24) * Math.PI * 2 - Math.PI
    const start = scalpPoint(theta, 0.68, 0.008)
    const mid = scalpPoint(theta * 0.4 + Math.PI * 0.6, 0.96, 0.016)
    addRibbon(b, [start, mid, knot], [0.022, 0.016, 0.010])
  }
  // Flowing arched ponytail cascade
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2
    const spread = 0.012 + (i % 3) * 0.005
    const segs = 12
    const spine = []
    const ws = []
    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      const archZ = -0.058 * Math.sin(t * Math.PI * 0.65) - 0.024 * t
      const dropY = -0.255 * Math.pow(t, 1.15)
      const flare = 1 + 1.45 * Math.sin(t * Math.PI * 0.8)
      spine.push(new T.Vector3(
        knot.x + Math.cos(a) * spread * flare,
        knot.y + 0.016 * Math.sin(t * Math.PI * 0.55) + dropY,
        knot.z + Math.sin(a) * spread * 0.65 * flare + archZ
      ))
      ws.push(0.019 * (1 - 0.48 * t * t))
    }
    addRibbon(b, spine, ws)
  }
  group.add(buildBucketMesh(b, strandMat, 'Ponytail strands'))
  return [capMat, strandMat, tieMat]
}

export function createMomentumHair() {
  const group = new T.Group()
  group.name = 'Momentum hair'
  const holder = new T.Group()
  group.add(holder)

  const headQuat = new T.Quaternion()
  const deltaQ = new T.Quaternion()

  let currentStyle = 'none'
  let currentColor = '#302328'
  let ownedMats = []

  function clear() {
    while (holder.children.length) {
      const child = holder.children.pop()
      child.traverse(o => {
        if (o.geometry) o.geometry.dispose()
      })
    }
    for (const m of ownedMats) m.dispose()
    ownedMats = []
  }

  function rebuild(style, color) {
    clear()
    currentStyle = style
    currentColor = color
    if (!style || style === 'none') return
    if (style === 'short-crop') ownedMats = buildShortCrop(holder, color)
    else if (style === 'side-part') ownedMats = buildSidePart(holder, color)
    else if (style === 'bob') ownedMats = buildDrapedHair(holder, color, { length: 0.145, waveAmp: 0.003, waveFreq: 1.4, flare: 0.022, bangs: true, name: 'Classic bob' })
    else if (style === 'shoulder-waves') ownedMats = buildDrapedHair(holder, color, { length: 0.235, waveAmp: 0.009, waveFreq: 2.8, flare: 0.032, bangs: true, name: 'Shoulder waves' })
    else if (style === 'ponytail') ownedMats = buildPonytail(holder, color)
    else if (style === 'long-straight') ownedMats = buildDrapedHair(holder, color, { length: 0.34, waveAmp: 0.003, waveFreq: 1.2, flare: 0.036, bangs: true, name: 'Long straight hair' })
  }

  function update(m, look = {}) {
    const show = look.showHair !== false && look.shade !== 'wire'
    const style = look.mhrHairStyle || 'none'
    const color = look.hairColor || '#302328'
    if (!show || style === 'none') {
      group.visible = false
      return
    }
    group.visible = true
    if (style !== currentStyle || color !== currentColor) rebuild(style, color)

    if (!m.joints || !m.rotations) return
    const j = HEAD_JOINT
    holder.position.set(m.joints[j * 3], m.joints[j * 3 + 1], m.joints[j * 3 + 2])
    headQuat.set(m.rotations[j * 4], m.rotations[j * 4 + 1], m.rotations[j * 4 + 2], m.rotations[j * 4 + 3])
    deltaQ.multiplyQuaternions(headQuat, BASE_HEAD_INV)
    holder.quaternion.copy(deltaQ)
    const s = m.scales ? m.scales[j] : 1
    holder.scale.setScalar(s)

    const clay = look.shade === 'clay' || look.shade === 'rig'
    for (const mat of ownedMats) {
      if (clay) mat.color.set('#828186')
      else if (mat.name !== 'Hair tie') mat.color.set(color)
    }
  }

  function dispose() {
    clear()
    group.removeFromParent()
  }

  return { group, update, dispose }
}
