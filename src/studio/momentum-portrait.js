// Procedural, MIT-licensed 3D portrait layer for the Momentum Human Rig (MHR v1.2.2).
//
// MHR's single watertight mesh bridges each palpebral fissure with exactly 57
// stretched front-facing skin triangles (y-span > 0.18 cm), behind which sit
// the real eye joint centers (r_eye = 122, l_eye = 124). At load time we:
//   1. Locate those flat eyelid-zipper cap triangles directly from body.anchor
//      and body.indices (no binary MHR data copied into source code).
//   2. Expose a filtered render index buffer omitting only those cap faces so
//      MHR's high-resolution upper and lower eyelid rims frame the socket.
//   3. Mount exactly two high-resolution procedural eyeballs (sclera, radial
//      fibrous iris, pupil, limbal ring, glossy wet cornea dome) plus dark
//      socket backing shields so zero gaps appear from any camera angle.
//   4. Anchor delicate curved 3D eyelash ribbons along the exact extracted upper
//      and lower eyelid rim vertices, and sculpted layered 3D eyebrow arches
//      above each brow ridge, tracked vertex-for-vertex every frame.
import * as T from 'three'

export const momentumEyeColors = Object.freeze([
  Object.freeze({ id: 'brown', label: 'Warm Brown', hex: '#5c3a21' }),
  Object.freeze({ id: 'hazel', label: 'Hazel', hex: '#7a6335' }),
  Object.freeze({ id: 'amber', label: 'Amber', hex: '#a4692c' }),
  Object.freeze({ id: 'green', label: 'Green', hex: '#4a6b4f' }),
  Object.freeze({ id: 'blue', label: 'Blue', hex: '#4b7399' }),
  Object.freeze({ id: 'grey', label: 'Slate Grey', hex: '#6c7883' }),
  Object.freeze({ id: 'dark', label: 'Dark Espresso', hex: '#281b14' }),
  Object.freeze({ id: 'violet', label: 'Violet', hex: '#6e5a88' }),
])

export const momentumBrowStyles = Object.freeze([
  Object.freeze({ id: 'natural', label: 'Natural' }),
  Object.freeze({ id: 'soft', label: 'Soft' }),
  Object.freeze({ id: 'full', label: 'Full' }),
  Object.freeze({ id: 'defined', label: 'Defined' }),
  Object.freeze({ id: 'arched', label: 'Arched' }),
  Object.freeze({ id: 'none', label: 'None' }),
])

export const momentumExpressions = Object.freeze([
  Object.freeze({ id: 'neutral', label: 'Neutral', weights: Object.freeze({}) }),
  Object.freeze({ id: 'calm', label: 'Calm', weights: Object.freeze({ 20: 0.14, 21: 0.14, 60: 0.18 }) }),
  Object.freeze({ id: 'smile', label: 'Soft Smile', weights: Object.freeze({ 10: 0.34, 60: 0.36, 70: 0.25 }) }),
  Object.freeze({ id: 'bright', label: 'Warm Smile', weights: Object.freeze({ 10: 0.48, 32: 0.28, 60: 0.42, 20: 0.18, 21: 0.18 }) }),
  Object.freeze({ id: 'focused', label: 'Focused', weights: Object.freeze({ 20: -0.08, 21: -0.08, 28: 0.25, 29: 0.25 }) }),
  Object.freeze({ id: 'blink', label: 'Closed Eyes', weights: Object.freeze({ 12: 0.96, 13: 0.96 }) }),
])

export function expressionVector(id) {
  const preset = momentumExpressions.find(p => p.id === id)
  if (!preset || !Object.keys(preset.weights).length) return undefined
  const out = new Float32Array(72)
  for (const [k, v] of Object.entries(preset.weights)) out[Number(k)] = v
  return out
}

const HEAD_JOINT = 113
const RIGHT_EYE_JOINT = 122
const LEFT_EYE_JOINT = 124

// Deterministic hash for natural fibrous iris variation.
function hash2(a, b) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x))
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// Generate a crisp 512x512 procedural sclera + iris + pupil canvas texture.
// Planar front-hemisphere UV mapping aligns iris cleanly along +Z.
const irisTexCache = new Map()
function getIrisTexture(hex, irisScale = 1, brightness = 1) {
  const key = `${hex}|${irisScale.toFixed(2)}|${brightness.toFixed(2)}`
  const existing = irisTexCache.get(key)
  if (existing) return existing

  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(size, size)
  const d = img.data

  const baseCol = new T.Color(hex)
  const br = clamp(baseCol.r * brightness, 0, 1)
  const bg = clamp(baseCol.g * brightness, 0, 1)
  const bb = clamp(baseCol.b * brightness, 0, 1)

  const irisR = 0.435 * irisScale
  const pupilR = 0.148 * irisScale
  const half = size * 0.5

  for (let py = 0; py < size; py++) {
    const ny = (py + 0.5 - half) / half
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5 - half) / half
      const r = Math.hypot(nx, ny)
      const angle = Math.atan2(ny, nx)
      const i = (py * size + px) * 4

      // Warm ivory sclera with subtle rose tint near the outer edges and soft
      // upper-eyelid shadow band so the eye feels naturally seated inside the lid.
      let cr = 0.905
      let cg = 0.888
      let cb = 0.872

      const edgeWarmth = smoothstep(irisR * 1.15, 0.72, r)
      const veinN = Math.pow(Math.abs(Math.sin(angle * 23 + hash2(Math.floor(angle * 7), 3) * 3.1 + r * 6)), 18)
      const veins = veinN * edgeWarmth * (1 - smoothstep(0.65, 0.92, r)) * 0.16
      cr = cr - 0.02 * edgeWarmth + veins * 0.14
      cg = cg - 0.065 * edgeWarmth - veins * 0.25
      cb = cb - 0.075 * edgeWarmth - veins * 0.28

      // Subtle darker sclera shadow around the upper lid margin and corners
      const cornerAO = 1 - 0.30 * smoothstep(0.38, 0.85, Math.abs(nx))
      const topShadow = 1 - 0.42 * smoothstep(-0.08, -0.44, ny)

      if (r < irisR * 1.12) {
        // Subtle bluish-warm limbal transition on the sclera just outside the iris
        const halo = 1 - smoothstep(irisR * 0.96, irisR * 1.12, r)
        cr = cr * (1 - halo * 0.22) + 0.18 * halo * 0.22
        cg = cg * (1 - halo * 0.22) + 0.22 * halo * 0.22
        cb = cb * (1 - halo * 0.22) + 0.26 * halo * 0.22
      }

      if (r <= irisR) {
        const t = r / irisR // 0 at center, 1 at limbus
        const radial1 = Math.sin(angle * 64 + Math.sin(angle * 9) * 1.4 + t * 5.2) * 0.5 + 0.5
        const radial2 = Math.sin(angle * 118 - Math.cos(angle * 17) * 2.1 + t * 9.0) * 0.5 + 0.5
        const crypt = smoothstep(0.28, 0.82, radial1 * 0.62 + radial2 * 0.38)
        const collarette = Math.exp(-Math.pow((t - 0.42) / 0.14, 2))
        const limbus = smoothstep(0.76, 1.0, t)
        const shade = 0.64 + 0.48 * crypt + 0.22 * collarette

        // Subtle golden-amber inner collarette warmth for lifelike depth
        let ir = clamp(br * shade + collarette * 0.085, 0, 1)
        let ig = clamp(bg * shade + collarette * 0.048, 0, 1)
        let ib = clamp(bb * shade * 0.95, 0, 1)

        // Subtle lower-hemisphere internal caustics bounce (eye optics feel!)
        const bounce = smoothstep(-0.05, 0.24, ny) * (1 - limbus) * 0.22
        ir = clamp(ir + ir * bounce + bounce * 0.05, 0, 1)
        ig = clamp(ig + ig * bounce + bounce * 0.045, 0, 1)
        ib = clamp(ib + ib * bounce + bounce * 0.035, 0, 1)

        // Dark limbal ring
        ir *= 1 - limbus * 0.72
        ig *= 1 - limbus * 0.72
        ib *= 1 - limbus * 0.68

        // Crisp deep pupil with feathered inner edge
        const pupilMask = 1 - smoothstep(pupilR * 0.82, pupilR * 1.06, r)
        ir = ir * (1 - pupilMask) + 0.014 * pupilMask
        ig = ig * (1 - pupilMask) + 0.014 * pupilMask
        ib = ib * (1 - pupilMask) + 0.018 * pupilMask

        // Soft anti-aliased blend across the outer limbus
        const irisAlpha = 1 - smoothstep(irisR * 0.95, irisR * 1.01, r)
        cr = cr * (1 - irisAlpha) + ir * irisAlpha
        cg = cg * (1 - irisAlpha) + ig * irisAlpha
        cb = cb * (1 - irisAlpha) + ib * irisAlpha
      }

      const shadeAll = cornerAO * topShadow
      d[i] = Math.round(clamp(cr * shadeAll, 0, 1) * 255)
      d[i + 1] = Math.round(clamp(cg * shadeAll, 0, 1) * 255)
      d[i + 2] = Math.round(clamp(cb * shadeAll, 0, 1) * 255)
      d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)

  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = SRGB()
  tex.anisotropy = 4
  tex.needsUpdate = true
  irisTexCache.set(key, tex)
  return tex
}

function SRGB() {
  return T.SRGBColorSpace
}

// Discover MHR's closed-eyelid zipper strip triangles and ordered upper/lower rim
// vertex loops directly from the neutral anchor mesh (in metres).
function discoverEyeSockets(body) {
  const anchor = body.anchor
  const idx = body.indices
  const triCount = idx.length / 3
  const hidden = new Uint8Array(triCount)
  const sides = []

  for (const [name, sign] of [['left', 1], ['right', -1]]) {
    const capTris = []
    const edgeCount = new Map()
    const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`)

    for (let t = 0; t < triCount; t++) {
      const a = idx[t * 3]
      const b = idx[t * 3 + 1]
      const c = idx[t * 3 + 2]
      const ax = anchor[a * 3], ay = anchor[a * 3 + 1], az = anchor[a * 3 + 2]
      const bx = anchor[b * 3], by = anchor[b * 3 + 1], bz = anchor[b * 3 + 2]
      const cx = anchor[c * 3], cy = anchor[c * 3 + 1], cz = anchor[c * 3 + 2]
      const mx = ((ax + bx + cx) / 3) * sign
      const my = (ay + by + cy) / 3
      const mz = (az + bz + cz) / 3
      if (mx <= 0.017 || mx >= 0.0475 || my <= 1.6175 || my >= 1.6285 || mz <= 0.109) continue
      const yspan = Math.max(ay, by, cy) - Math.min(ay, by, cy)
      if (yspan <= 0.0018) continue

      hidden[t] = 1
      capTris.push(t)
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const k = edgeKey(u, v)
        edgeCount.set(k, (edgeCount.get(k) || 0) + 1)
      }
    }

    const rimSet = new Set()
    for (const [k, count] of edgeCount) {
      if (count !== 1) continue
      const [u, v] = k.split('_').map(Number)
      rimSet.add(u)
      rimSet.add(v)
    }

    // Deduplicate UV-split coordinates by physical position, keeping render vertex index.
    const dedup = []
    for (const vi of rimSet) {
      const x = anchor[vi * 3], y = anchor[vi * 3 + 1], z = anchor[vi * 3 + 2]
      let dup = false
      for (const o of dedup) {
        if (Math.hypot(x - o.x, y - o.y, z - o.z) < 0.00015) {
          dup = true
          break
        }
      }
      if (!dup) dedup.push({ vi, x, y, z, ax: x * sign })
    }

    const upper = []
    const lower = []
    let minX = Infinity, maxX = -Infinity
    let minY = Infinity, maxY = -Infinity
    let midZ = 0
    for (const p of dedup) {
      if (p.ax < minX) minX = p.ax
      if (p.ax > maxX) maxX = p.ax
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
      midZ += p.z
    }
    midZ /= dedup.length || 1
    const midY = (minY + maxY) * 0.5
    // Split cleanly by upper/lower palpebral arch, sorted inner → outer corner
    for (const p of dedup) {
      if (p.ax < minX + 0.0012 || p.ax > maxX - 0.0012) continue
      if (p.y >= midY) upper.push(p)
      else lower.push(p)
    }
    upper.sort((p, q) => p.ax - q.ax)
    lower.sort((p, q) => p.ax - q.ax)

    const innerCorner = dedup.reduce((best, p) => (p.ax < best.ax ? p : best), dedup[0])
    const outerCorner = dedup.reduce((best, p) => (p.ax > best.ax ? p : best), dedup[0])

    sides.push({
      name,
      sign,
      joint: sign > 0 ? LEFT_EYE_JOINT : RIGHT_EYE_JOINT,
      upper: upper.map(p => p.vi),
      lower: lower.map(p => p.vi),
      inner: innerCorner?.vi ?? body.landmarks[name].eyeInner,
      outer: outerCorner?.vi ?? body.landmarks[name].eyeOuter,
      center: new T.Vector3(
        sign * (minX + maxX) * 0.5,
        midY,
        midZ
      ),
      width: maxX - minX,
      height: maxY - minY,
      rimCount: dedup.length,
      capCount: capTris.length,
    })
  }

  // Build filtered index buffer (omitting only the 114 flat lid-cap triangles)
  let kept = 0
  for (let t = 0; t < triCount; t++) if (!hidden[t]) kept++
  const filteredIndices = new (idx.constructor)(kept * 3)
  for (let t = 0, w = 0; t < triCount; t++) {
    if (hidden[t]) continue
    filteredIndices[w++] = idx[t * 3]
    filteredIndices[w++] = idx[t * 3 + 1]
    filteredIndices[w++] = idx[t * 3 + 2]
  }

  return { sides, filteredIndices, hiddenCount: triCount - kept }
}

// Precompute brow anchor vertex indices following MHR's natural supraorbital ridge.
function discoverBrowAnchors(body) {
  const anchor = body.anchor
  const count = anchor.length / 3
  const sides = []
  for (const [name, sign] of [['left', 1], ['right', -1]]) {
    const stations = 13
    const verts = []
    for (let s = 0; s < stations; s++) {
      const t = s / (stations - 1)
      const tx = sign * (0.0155 + t * 0.0365)
      // Gentle natural arch peaking around t ≈ 0.62
      const ty = 1.6378 + Math.sin(t * Math.PI * 0.90) * 0.0032 + (t > 0.65 ? -(t - 0.65) * 0.0046 : 0)
      const tz = 0.130 - t * 0.019
      let best = -1
      let bestD2 = Infinity
      for (let i = 0; i < count; i++) {
        const dx = anchor[i * 3] - tx
        const dy = anchor[i * 3 + 1] - ty
        const dz = anchor[i * 3 + 2] - tz
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 < bestD2) {
          bestD2 = d2
          best = i
        }
      }
      verts.push({ vi: best, t })
    }
    sides.push({ name, sign, verts })
  }
  return sides
}

// Soft procedural tapered hair-strand alpha texture for brows & lashes.
let lashAlphaTex = null
function getLashAlpha() {
  if (lashAlphaTex) return lashAlphaTex
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(64, 64)
  for (let y = 0; y < 64; y++) {
    const v = y / 63 // 0 = root, 1 = tip
    for (let x = 0; x < 64; x++) {
      const u = x / 63
      const taper = 1 - Math.pow(v, 1.8)
      const edge = 1 - smoothstep(0.32 * taper, 0.5 * taper + 0.02, Math.abs(u - 0.5))
      const a = clamp(edge * (1 - smoothstep(0.75, 1.0, v)) * smoothstep(0.0, 0.08, v), 0, 1)
      const idx = (y * 64 + x) * 4
      img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = 255
      img.data[idx + 3] = Math.round(a * 255)
    }
  }
  ctx.putImageData(img, 0, 0)
  lashAlphaTex = new T.CanvasTexture(c)
  lashAlphaTex.needsUpdate = true
  return lashAlphaTex
}

// Build a dynamic eyelash ribbon mesh tracking an ordered list of rim vertex indices.
function createLashStrip(count, isUpper) {
  const segs = 3
  const vCount = count * (segs + 1) * 2
  const positions = new Float32Array(vCount * 3)
  const uvs = new Float32Array(vCount * 2)
  const indices = []
  for (let i = 0; i < count; i++) {
    const base = i * (segs + 1) * 2
    for (let s = 0; s <= segs; s++) {
      const v = s / segs
      const l = base + s * 2
      const r = l + 1
      uvs[l * 2] = 0
      uvs[l * 2 + 1] = v
      uvs[r * 2] = 1
      uvs[r * 2 + 1] = v
      if (s < segs) {
        const l2 = l + 2
        const r2 = r + 2
        indices.push(l, r, l2, r, r2, l2)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  const mat = new T.MeshStandardMaterial({
    color: new T.Color('#1f1714'),
    alphaMap: getLashAlpha(),
    alphaTest: 0.08,
    transparent: true,
    roughness: 0.58,
    metalness: 0,
    side: T.DoubleSide,
    depthWrite: false,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.name = isUpper ? 'Upper eyelashes' : 'Lower eyelashes'
  mesh.renderOrder = 3
  return { mesh, geo, mat, positions, count, segs, isUpper }
}

// Build layered sculpted 3D eyebrow hair-ribbon mesh tracking brow anchor vertices.
function createBrowStrip(name, strands = 42) {
  const segs = 2
  const vCount = strands * (segs + 1) * 2
  const positions = new Float32Array(vCount * 3)
  const uvs = new Float32Array(vCount * 2)
  const indices = []
  for (let i = 0; i < strands; i++) {
    const base = i * (segs + 1) * 2
    for (let s = 0; s <= segs; s++) {
      const v = s / segs
      const l = base + s * 2
      uvs[l * 2] = 0
      uvs[l * 2 + 1] = v
      uvs[(l + 1) * 2] = 1
      uvs[(l + 1) * 2 + 1] = v
      if (s < segs) {
        indices.push(l, l + 1, l + 2, l + 1, l + 3, l + 2)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  const mat = new T.MeshStandardMaterial({
    color: new T.Color('#302328'),
    alphaMap: getLashAlpha(),
    alphaTest: 0.06,
    transparent: true,
    roughness: 0.72,
    metalness: 0,
    side: T.DoubleSide,
    depthWrite: false,
    opacity: 0.88,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.name = name
  mesh.renderOrder = 3
  return { mesh, geo, mat, positions, strands, segs }
}

function makePlanarFrontSphere(radius, segW = 48, segH = 36) {
  const geo = new T.SphereGeometry(radius, segW, segH)
  const pos = geo.attributes.position
  const uv = geo.attributes.uv
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    if (z >= -radius * 0.25) {
      uv.setXY(i, 0.5 + x / (2 * radius), 0.5 + y / (2 * radius))
    } else {
      uv.setXY(i, 0.06, 0.5)
    }
  }
  uv.needsUpdate = true
  return geo
}

export function createMomentumPortrait(body) {
  const sockets = discoverEyeSockets(body)
  const browDefs = discoverBrowAnchors(body)
  const group = new T.Group()
  group.name = 'Momentum portrait'

  const headQuat = new T.Quaternion()
  // ibp[113] is already the inverse rest quaternion of c_head ([-0.5, -0.5, -0.5, 0.5]).
  // Multiplying headQuat * baseHeadQ gives exact world-space head delta (identity at rest!).
  const baseHeadQ = new T.Quaternion(-0.5, -0.5, -0.5, 0.5)
  const deltaQ = new T.Quaternion()
  const tmpA = new T.Vector3()
  const tmpB = new T.Vector3()
  const tmpC = new T.Vector3()
  const tmpUp = new T.Vector3()
  const tmpFwd = new T.Vector3()
  const tmpRight = new T.Vector3()
  const tmpOut = new T.Vector3()
  const tmpSide = new T.Vector3()

  // Build EXACTLY TWO anatomical eyeballs (Left + Right), each with:
  //   - Sclera + Iris + Pupil textured sphere
  //   - Glossy transparent wet cornea dome for crisp studio catchlight
  //   - Recessed dark inner socket liner to prevent side-angle gaps
  const unitEyeRadius = 0.0118
  const eyeGeo = makePlanarFrontSphere(unitEyeRadius, 48, 36)
  const corneaGeo = new T.SphereGeometry(unitEyeRadius * 1.018, 36, 28)
  const backGeo = new T.SphereGeometry(unitEyeRadius * 1.12, 24, 18, 0, Math.PI * 2, 0, Math.PI)
  const backMat = new T.MeshBasicMaterial({ color: 0x160d0c, side: T.BackSide })

  const eyeRigs = sockets.sides.map(side => {
    const holder = new T.Group()
    holder.name = side.name === 'left' ? 'Left eye' : 'Right eye'

    const eyeMat = new T.MeshStandardMaterial({
      map: getIrisTexture('#5c3a21', 1, 1),
      roughness: 0.24,
      metalness: 0.0,
    })
    const ball = new T.Mesh(eyeGeo, eyeMat)
    ball.name = holder.name + ' globe'
    ball.castShadow = false
    ball.receiveShadow = false

    const corneaMat = new T.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.025,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      depthWrite: false,
      reflectivity: 1.0,
    })
    const cornea = new T.Mesh(corneaGeo, corneaMat)
    cornea.name = holder.name + ' cornea'
    cornea.renderOrder = 2

    const back = new T.Mesh(backGeo, backMat)
    back.name = holder.name + ' socket liner'
    // Keep liner disabled: the solid sclera/iris sphere already fills the socket
    // corner-to-corner, and a larger BackSide shell can poke beneath the thin lower lid!
    back.visible = false

    holder.add(back, ball, cornea)
    group.add(holder)

    const upperLashes = createLashStrip(Math.max(12, Math.min(24, side.upper.length)), true)
    const lowerLashes = createLashStrip(Math.max(10, Math.min(20, side.lower.length)), false)
    group.add(upperLashes.mesh, lowerLashes.mesh)

    return { side, holder, ball, cornea, eyeMat, corneaMat, upperLashes, lowerLashes }
  })

  const browRigs = browDefs.map(def => {
    const strip = createBrowStrip(def.name === 'left' ? 'Left eyebrow' : 'Right eyebrow', 68)
    group.add(strip.mesh)
    return { def, strip }
  })

  let lastTexKey = ''

  function updateLashes(strip, vertList, pos, sign, scale, fullness, fwd, up, right) {
    const { positions, count, segs, isUpper } = strip
    if (!vertList.length) return
    const n = vertList.length
    for (let i = 0; i < count; i++) {
      const f = (i + 0.5) / count
      const srcIdx = Math.min(n - 1, Math.floor(f * n))
      const vi = vertList[srcIdx]
      const x = pos[vi * 3], y = pos[vi * 3 + 1], z = pos[vi * 3 + 2]

      const centerWeight = Math.sin(f * Math.PI)
      const len = (isUpper ? 0.0024 + 0.0014 * fullness : 0.0005 + 0.0003 * fullness) *
        (0.55 + 0.55 * centerWeight) * scale
      const halfW = (isUpper ? 0.00058 + 0.00024 * fullness : 0.00022) * scale
      const splay = (f - 0.35) * sign * 0.24

      const base = i * (segs + 1) * 2
      for (let s = 0; s <= segs; s++) {
        const v = s / segs
        const curl = isUpper ? (v * v * 0.72 + v * 0.18) : -(v * 0.22)
        const reach = v * (isUpper ? 0.86 : 0.40)
        tmpOut.set(x, y, z)
          .addScaledVector(fwd, reach * len + (isUpper ? 0.00022 : 0.00008) * scale)
          .addScaledVector(up, curl * len * (isUpper ? 0.50 : 0.28))
          .addScaledVector(right, splay * v * len)

        const l = (base + s * 2) * 3
        const r = l + 3
        positions[l] = tmpOut.x - right.x * halfW
        positions[l + 1] = tmpOut.y - right.y * halfW
        positions[l + 2] = tmpOut.z - right.z * halfW
        positions[r] = tmpOut.x + right.x * halfW
        positions[r + 1] = tmpOut.y + right.y * halfW
        positions[r + 2] = tmpOut.z + right.z * halfW
      }
    }
    strip.geo.attributes.position.needsUpdate = true
    strip.geo.computeVertexNormals()
  }

  function updateBrows(rig, pos, style, density, color, scale, fwd, up, right) {
    const { def, strip } = rig
    const { positions, strands, segs } = strip
    if (style === 'none' || density <= 0.01) {
      strip.mesh.visible = false
      return
    }
    strip.mesh.visible = true
    strip.mat.color.set(color)
    const archMul = style === 'arched' ? 1.55 : style === 'defined' ? 1.15 : style === 'soft' ? 0.78 : 1.0
    const thickMul = style === 'full' ? 1.38 : style === 'defined' ? 1.06 : style === 'soft' ? 0.82 : 1.0
    strip.mat.opacity = clamp((0.68 + density * 0.28) * (style === 'soft' ? 0.76 : 1), 0, 0.96)

    const pts = def.verts
    const sign = def.sign
    for (let i = 0; i < strands; i++) {
      const f = i / Math.max(1, strands - 1)
      const g = f * (pts.length - 1)
      const i0 = Math.min(pts.length - 2, Math.floor(g))
      const frac = g - i0
      const v0 = pts[i0].vi
      const v1 = pts[i0 + 1].vi

      const px = pos[v0 * 3] * (1 - frac) + pos[v1 * 3] * frac
      const py = pos[v0 * 3 + 1] * (1 - frac) + pos[v1 * 3 + 1] * frac
      const pz = pos[v0 * 3 + 2] * (1 - frac) + pos[v1 * 3 + 2] * frac

      // Slight row stagger for soft organic feathered brow look
      const jitter = (hash2(i, sign * 7) - 0.5) * 0.0024 * thickMul * scale
      const archLift = Math.sin(Math.pow(f, 0.88) * Math.PI) * 0.0011 * archMul * scale
      const tailTaper = (1 - smoothstep(0.60, 1.0, f)) * 0.55 + 0.45
      const headTaper = smoothstep(0.0, 0.14, f) * 0.45 + 0.55
      const strandLen = 0.0052 * (0.68 + 0.42 * tailTaper) * (0.78 + 0.28 * hash2(i, 19)) * scale
      const halfW = 0.0024 * thickMul * tailTaper * headTaper * scale
      const liftAngle = f < 0.25 ? 0.35 : f < 0.62 ? 0.08 : -0.14

      tmpSide.copy(right).multiplyScalar(sign)
      const base = i * (segs + 1) * 2
      for (let s = 0; s <= segs; s++) {
        const v = s / segs
        tmpOut.set(px, py, pz)
          .addScaledVector(fwd, 0.0016 * scale)
          .addScaledVector(up, jitter + archLift + v * strandLen * liftAngle)
          .addScaledVector(tmpSide, (v - 0.35) * strandLen * 0.90)

        const l = (base + s * 2) * 3
        const r = l + 3
        positions[l] = tmpOut.x - up.x * halfW
        positions[l + 1] = tmpOut.y - up.y * halfW
        positions[l + 2] = tmpOut.z - up.z * halfW
        positions[r] = tmpOut.x + up.x * halfW
        positions[r + 1] = tmpOut.y + up.y * halfW
        positions[r + 2] = tmpOut.z + up.z * halfW
      }
    }
    strip.geo.attributes.position.needsUpdate = true
    strip.geo.computeVertexNormals()
  }

  function update(m, look = {}) {
    const pos = m.positions
    const rots = m.rotations
    const scales = m.scales
    if (!pos || !rots) return

    const wire = look.shade === 'wire'
    const clay = look.shade === 'clay' || look.shade === 'rig'
    group.visible = !wire

    const headScale = scales ? scales[HEAD_JOINT] : 1
    // Approximate overall metric scale from body height relative to MHR neutral 172.6 cm
    const heightScale = (m.values?.height ?? 173) / 172.6
    const eyeScale = Math.max(0.72, Math.min(1.45, headScale * 1))
    void heightScale

    headQuat.set(
      rots[HEAD_JOINT * 4],
      rots[HEAD_JOINT * 4 + 1],
      rots[HEAD_JOINT * 4 + 2],
      rots[HEAD_JOINT * 4 + 3]
    )
    deltaQ.multiplyQuaternions(headQuat, baseHeadQ)
    tmpRight.set(1, 0, 0).applyQuaternion(deltaQ).normalize()
    tmpUp.set(0, 1, 0).applyQuaternion(deltaQ).normalize()
    tmpFwd.set(0, 0, 1).applyQuaternion(deltaQ).normalize()

    const eyeColor = look.mhrEyeColor || '#5c3a21'
    const irisSize = clamp(look.mhrIrisSize ?? 1.0, 0.82, 1.24)
    const irisBright = clamp(look.mhrIrisBright ?? 1.0, 0.65, 1.45)
    const texKey = `${eyeColor}|${irisSize.toFixed(2)}|${irisBright.toFixed(2)}`
    if (texKey !== lastTexKey) {
      lastTexKey = texKey
      const tex = getIrisTexture(eyeColor, irisSize, irisBright)
      for (const rig of eyeRigs) {
        rig.eyeMat.map = tex
        rig.eyeMat.needsUpdate = true
      }
    }

    const browStyle = look.mhrBrowStyle || 'natural'
    const browColor = look.mhrBrowColor || look.hairColor || '#302328'
    const browDensity = clamp((look.mhrBrowDensity ?? 78) * 0.01, 0, 1)
    const lashFull = clamp((look.mhrLashFullness ?? 55) * 0.01, 0, 1)

    for (const rig of eyeRigs) {
      const { side, holder, ball, cornea, eyeMat, corneaMat, upperLashes, lowerLashes } = rig
      // Measure actual posed eye socket center & span directly from eyelid corners!
      const li = side.inner * 3
      const lo = side.outer * 3
      tmpA.set(pos[li], pos[li + 1], pos[li + 2])
      tmpB.set(pos[lo], pos[lo + 1], pos[lo + 2])
      const span = tmpA.distanceTo(tmpB)
      // Midpoint of inner/outer corners, plus subtle average with upper/lower center
      tmpC.addVectors(tmpA, tmpB).multiplyScalar(0.5)

      let uSumY = 0, uSumZ = 0, lSumY = 0, lSumZ = 0
      const uMid = side.upper[Math.floor(side.upper.length * 0.5)]
      const lMid = side.lower[Math.floor(side.lower.length * 0.5)]
      if (uMid != null && lMid != null) {
        uSumY = pos[uMid * 3 + 1]
        uSumZ = pos[uMid * 3 + 2]
        lSumY = pos[lMid * 3 + 1]
        lSumZ = pos[lMid * 3 + 2]
        tmpC.y = tmpC.y * 0.35 + (uSumY + lSumY) * 0.5 * 0.65
        tmpC.z = tmpC.z * 0.25 + (uSumZ + lSumZ) * 0.5 * 0.75
      }

      // Compute globe radius so cornea dome sits flush just behind the eyelid rims
      // while completely filling the palpebral fissure corner-to-corner with zero gaps.
      const r = Math.max(0.0106, span * 0.48)
      const sFactor = r / unitEyeRadius
      // Pull eye center back by ~0.88*r along head-forward axis so the sclera & iris
      // remain cleanly seated inside the upper and lower eyelids without poking below.
      holder.position.copy(tmpC)
        .addScaledVector(tmpFwd, -r * 0.88)
        .addScaledVector(tmpUp, -0.00025 * eyeScale)
      holder.quaternion.copy(deltaQ)
      holder.scale.setScalar(sFactor)

      ball.visible = true
      cornea.visible = !clay
      eyeMat.color.set(clay ? '#c9c8cb' : '#ffffff')
      eyeMat.map = clay ? null : getIrisTexture(eyeColor, irisSize, irisBright)
      eyeMat.roughness = clay ? 0.68 : 0.20
      corneaMat.opacity = 0.12

      upperLashes.mesh.visible = !clay && lashFull > 0.02
      lowerLashes.mesh.visible = false
      if (upperLashes.mesh.visible) {
        upperLashes.mat.color.set(browColor).multiplyScalar(0.45)
        upperLashes.mat.opacity = 0.92
        updateLashes(upperLashes, side.upper, pos, side.sign, eyeScale, lashFull, tmpFwd, tmpUp, tmpRight)
      }
    }

    for (const rig of browRigs) {
      if (clay) {
        rig.strip.mesh.visible = false
        continue
      }
      updateBrows(rig, pos, browStyle, browDensity, browColor, eyeScale, tmpFwd, tmpUp, tmpRight)
    }
  }

  function dispose() {
    group.removeFromParent()
    eyeGeo.dispose()
    corneaGeo.dispose()
    backGeo.dispose()
    backMat.dispose()
    for (const rig of eyeRigs) {
      rig.eyeMat.dispose()
      rig.corneaMat.dispose()
      rig.upperLashes.geo.dispose()
      rig.upperLashes.mat.dispose()
      rig.lowerLashes.geo.dispose()
      rig.lowerLashes.mat.dispose()
    }
    for (const rig of browRigs) {
      rig.strip.geo.dispose()
      rig.strip.mat.dispose()
    }
  }

  return {
    group,
    sockets,
    filteredIndices: sockets.filteredIndices,
    hiddenCount: sockets.hiddenCount,
    update,
    dispose,
  }
}
