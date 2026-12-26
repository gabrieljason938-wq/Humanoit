// Procedural, MIT-licensed 3D wardrobe system for the Momentum Human Rig (MHR v1.2.2).
//
// Generates real 3D garment meshes fitted directly to MHR's live posed body
// vertices and normals (zero Epic MetaHuman assets, zero flat image substitutes).
// Every garment automatically conforms to:
//   - All body shape sliders (Female, Male, Petite, Athletic, Slim, Custom)
//   - All supported MHR poses (A-pose, T-pose, Relaxed, Contrapposto, Stride, Squat, Reach)
//   - Per-garment color, fabric PBR material, fit ease (mm), and visibility toggles
import * as T from 'three'

export const momentumGarmentCategories = Object.freeze([
  'All',
  'Tops',
  'Bottoms',
  'Dresses',
  'Footwear',
  'Accessories',
])

export const momentumFabrics = Object.freeze([
  Object.freeze({ id: 'cotton', label: 'Cotton', roughness: 0.86, metalness: 0.0, sheen: 0.22, bump: 0.0012, repeat: 18 }),
  Object.freeze({ id: 'knit', label: 'Rib Knit', roughness: 0.90, metalness: 0.0, sheen: 0.30, bump: 0.0022, repeat: 22 }),
  Object.freeze({ id: 'denim', label: 'Denim', roughness: 0.84, metalness: 0.0, sheen: 0.14, bump: 0.0020, repeat: 24 }),
  Object.freeze({ id: 'satin', label: 'Satin', roughness: 0.48, metalness: 0.04, sheen: 0.52, bump: 0.0006, repeat: 14 }),
  Object.freeze({ id: 'wool', label: 'Wool', roughness: 0.92, metalness: 0.0, sheen: 0.28, bump: 0.0026, repeat: 16 }),
  Object.freeze({ id: 'leather', label: 'Leather', roughness: 0.42, metalness: 0.06, sheen: 0.18, bump: 0.0014, repeat: 14 }),
])

export const momentumGarmentCatalog = Object.freeze([
  Object.freeze({ id: 'tshirt', name: 'Crew T-Shirt', slot: 'top', category: 'Tops', fabric: 'cotton', color: '#3b4252', ease: 10, coversTop: true }),
  Object.freeze({ id: 'tank', name: 'Fitted Tank Top', slot: 'top', category: 'Tops', fabric: 'cotton', color: '#d6d1ca', ease: 8, coversTop: true }),
  Object.freeze({ id: 'longsleeve', name: 'Long-Sleeve Knit', slot: 'top', category: 'Tops', fabric: 'knit', color: '#4d5b54', ease: 10, coversTop: true }),
  Object.freeze({ id: 'jacket', name: 'Cropped Jacket', slot: 'outer', category: 'Tops', fabric: 'leather', color: '#26242a', ease: 14, coversTop: true }),
  Object.freeze({ id: 'shorts', name: 'Tailored Shorts', slot: 'bottom', category: 'Bottoms', fabric: 'denim', color: '#324259', ease: 6, coversBottom: true }),
  Object.freeze({ id: 'trousers', name: 'Straight Trousers', slot: 'bottom', category: 'Bottoms', fabric: 'cotton', color: '#2c2f38', ease: 7, coversBottom: true }),
  Object.freeze({ id: 'skirt', name: 'Flared A-Line Skirt', slot: 'bottom', category: 'Bottoms', fabric: 'satin', color: '#5c3c4f', ease: 8, coversBottom: true }),
  Object.freeze({ id: 'pleated-skirt', name: 'Pleated Skirt', slot: 'bottom', category: 'Bottoms', fabric: 'wool', color: '#353746', ease: 9, coversBottom: true }),
  Object.freeze({ id: 'dress', name: 'A-Line Dress', slot: 'dress', category: 'Dresses', fabric: 'satin', color: '#6b3f4e', ease: 7, coversTop: true, coversBottom: true }),
  Object.freeze({ id: 'sneakers', name: 'Low-Top Sneakers', slot: 'feet', category: 'Footwear', fabric: 'leather', color: '#d8d6d2', ease: 8 }),
  Object.freeze({ id: 'boots', name: 'Ankle Boots', slot: 'feet', category: 'Footwear', fabric: 'leather', color: '#2a2220', ease: 8 }),
  Object.freeze({ id: 'belt', name: 'Classic Belt', slot: 'belt', category: 'Accessories', fabric: 'leather', color: '#2e221e', ease: 5 }),
  Object.freeze({ id: 'choker', name: 'Collar Choker', slot: 'neck', category: 'Accessories', fabric: 'leather', color: '#222026', ease: 3 }),
])

export const momentumGarmentMap = Object.freeze(
  Object.fromEntries(momentumGarmentCatalog.map(g => [g.id, g]))
)

export function garmentDefaults(id) {
  const def = momentumGarmentMap[id]
  if (!def) return null
  return { id: def.id, visible: true, color: def.color, fabric: def.fabric, ease: def.ease }
}

function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x))
}

function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// Procedural tileable PBR weave/grain bump textures (cached globally).
const fabricTexCache = new Map()
function getFabricBump(fabricId) {
  if (fabricTexCache.has(fabricId)) return fabricTexCache.get(fabricId)
  const size = 128
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0.5
      if (fabricId === 'knit') {
        const rib = Math.sin((x / size) * Math.PI * 2 * 16) * 0.5 + 0.5
        const stitch = Math.sin((y / size) * Math.PI * 2 * 24 + (x & 1) * 1.1) * 0.5 + 0.5
        v = 0.25 + 0.45 * rib + 0.30 * stitch
      } else if (fabricId === 'denim') {
        const twill = Math.sin(((x + y) / size) * Math.PI * 2 * 24) * 0.5 + 0.5
        const warp = Math.sin((x / size) * Math.PI * 2 * 32) * 0.5 + 0.5
        v = 0.32 + 0.48 * twill + 0.20 * warp
      } else if (fabricId === 'wool') {
        const n1 = Math.sin(x * 0.61 + Math.sin(y * 0.33) * 2.1) * 0.5 + 0.5
        const n2 = Math.cos(y * 0.77 + Math.sin(x * 0.41) * 1.8) * 0.5 + 0.5
        v = 0.28 + 0.36 * n1 + 0.36 * n2
      } else if (fabricId === 'leather') {
        const p1 = Math.sin(x * 0.37) * Math.cos(y * 0.43)
        const p2 = Math.sin((x * 0.91 + y * 0.63))
        v = 0.46 + 0.22 * p1 + 0.14 * p2
      } else if (fabricId === 'satin') {
        const sheen = Math.sin((x / size) * Math.PI * 2 * 32) * 0.5 + 0.5
        v = 0.45 + 0.16 * sheen
      } else {
        // Cotton plain weave
        const u = Math.sin((x / size) * Math.PI * 2 * 28) * 0.5 + 0.5
        const w = Math.sin((y / size) * Math.PI * 2 * 28) * 0.5 + 0.5
        v = 0.32 + 0.34 * u + 0.34 * w
      }
      const b = Math.round(clamp(v, 0, 1) * 255)
      const i = (y * size + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = b
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new T.CanvasTexture(c)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  const def = momentumFabrics.find(f => f.id === fabricId) || momentumFabrics[0]
  tex.repeat.set(def.repeat, def.repeat)
  fabricTexCache.set(fabricId, tex)
  return tex
}

function makeGarmentMaterial(color, fabricId = 'cotton', name = 'Garment') {
  const def = momentumFabrics.find(f => f.id === fabricId) || momentumFabrics[0]
  const mat = new T.MeshPhysicalMaterial({
    color: new T.Color(color),
    roughness: def.roughness,
    metalness: def.metalness,
    sheen: def.sheen,
    sheenRoughness: def.id === 'satin' ? 0.28 : 0.65,
    sheenColor: new T.Color(color).lerp(new T.Color('#ffffff'), def.id === 'satin' ? 0.42 : 0.20),
    bumpMap: getFabricBump(def.id),
    bumpScale: def.bump,
    side: T.DoubleSide,
  })
  mat.name = name
  return mat
}

// Anatomical vertex predicate functions in MHR neutral rest space (metres).
function predicateFor(id, regions) {
  switch (id) {
    case 'tshirt':
      return (x, y, z) => {
        const ax = Math.abs(x)
        const back = smooth(0.065, -0.04, z)
        const neck = y < 1.415 + 0.024 * back + 0.062 * smooth(0.01, 0.105, ax)
        const hem = y > 0.992
        const sleeve = ax < 0.295
        return neck && hem && sleeve
      }
    case 'tank':
      return (x, y, z, vi) => {
        const ax = Math.abs(x)
        const arm = regions.arms ? regions.arms[vi] : 0
        const back = smooth(0.065, -0.04, z)
        const neck = y < 1.388 + 0.026 * back + 0.072 * smooth(0.01, 0.115, ax)
        const armCut = ax < 0.168 + 0.012 * back - 0.032 * smooth(1.22, 1.39, y)
        return neck && y > 1.005 && (armCut || (arm < 0.2 && ax < 0.21))
      }
    case 'longsleeve':
      return (x, y, z, vi) => {
        const ax = Math.abs(x)
        const hand = regions.hands ? regions.hands[vi] : 0
        const back = smooth(0.065, -0.04, z)
        const neck = y < 1.425 + 0.020 * back + 0.056 * smooth(0.01, 0.10, ax)
        return neck && y > 0.975 && hand < 0.18 && ax < 0.545
      }
    case 'jacket':
      return (x, y, z, vi) => {
        const ax = Math.abs(x)
        const hand = regions.hands ? regions.hands[vi] : 0
        const back = smooth(0.065, -0.04, z)
        const neck = y < 1.440 + 0.018 * back + 0.058 * smooth(0.01, 0.10, ax)
        // Open front lapel cutout exposing shirt/skin underneath
        const openFront = z > 0.065 && ax < 0.056 + 0.032 * smooth(1.26, 1.43, y) && y > 1.04
        return neck && y > 1.035 && hand < 0.16 && ax < 0.535 && !openFront
      }
    case 'dress':
      // Bodice portion only (flared skirt loft attaches cleanly from waist ring)
      return (x, y, z, vi) => {
        const ax = Math.abs(x)
        const arm = regions.arms ? regions.arms[vi] : 0
        const back = smooth(0.065, -0.04, z)
        const neck = y < 1.385 + 0.030 * back + 0.072 * smooth(0.01, 0.115, ax)
        const armCut = ax < 0.166 + 0.012 * back - 0.032 * smooth(1.22, 1.39, y)
        return neck && y > 1.015 && (armCut || (arm < 0.18 && ax < 0.21))
      }
    case 'shorts':
      return (x, y) => {
        const ax = Math.abs(x)
        return y > 0.655 && y < 1.042 && ax < 0.275
      }
    case 'trousers':
      return (x, y) => {
        const ax = Math.abs(x)
        return y > 0.088 && y < 1.052 && ax < 0.295
      }
    case 'sneakers':
      return (x, y, z) => {
        const ax = Math.abs(x)
        const lowCollar = y < 0.078 + 0.014 * smooth(0.0, -0.09, z)
        const tongue = y < 0.092 && z > -0.03 && z < 0.035
        return (lowCollar || tongue) && ax > 0.11
      }
    case 'boots':
      return (x, y) => {
        const ax = Math.abs(x)
        return y < 0.165 && ax > 0.11
      }
    default:
      return null
  }
}

// Extract a clean welded submesh from MHR given a rest-space vertex predicate.
function extractSubmesh(body, predicate, easeMeters, extraHemLift = 0) {
  const anchor = body.anchor
  const srcIdx = body.indices
  const vCount = anchor.length / 3
  const keep = new Uint8Array(vCount)
  for (let i = 0; i < vCount; i++) {
    keep[i] = predicate(anchor[i * 3], anchor[i * 3 + 1], anchor[i * 3 + 2], i) ? 1 : 0
  }

  const map = new Int32Array(vCount).fill(-1)
  const localToSrc = []
  const outIdx = []
  const edgeCount = new Map()
  const eKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`)

  for (let t = 0; t < srcIdx.length; t += 3) {
    const a = srcIdx[t], b = srcIdx[t + 1], c = srcIdx[t + 2]
    if (!keep[a] || !keep[b] || !keep[c]) continue
    for (const v of [a, b, c]) {
      if (map[v] < 0) {
        map[v] = localToSrc.length
        localToSrc.push(v)
      }
    }
    const la = map[a], lb = map[b], lc = map[c]
    outIdx.push(la, lb, lc)
    for (const [u, w] of [[la, lb], [lb, lc], [lc, la]]) {
      const k = eKey(u, w)
      edgeCount.set(k, (edgeCount.get(k) || 0) + 1)
    }
  }

  const n = localToSrc.length
  const srcVerts = Int32Array.from(localToSrc)
  const isBorder = new Uint8Array(n)
  for (const [k, cnt] of edgeCount) {
    if (cnt === 1) {
      const [u, w] = k.split('_').map(Number)
      isBorder[u] = isBorder[w] = 1
    }
  }

  // Smooth box-style planar UVs from neutral rest coordinates
  const uvs = new Float32Array(n * 2)
  const offsets = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const sv = srcVerts[i]
    const x = anchor[sv * 3], y = anchor[sv * 3 + 1], z = anchor[sv * 3 + 2]
    const ang = Math.atan2(x, z) / (Math.PI * 2) + 0.5
    uvs[i * 2] = ang * 2.0
    uvs[i * 2 + 1] = y * 1.8
    // Subtle raised cuff rim along open garment hems for crisp tailored silhouette
    offsets[i] = easeMeters + (isBorder[i] ? extraHemLift : 0)
  }

  // Smooth boundary loops (3-pass Laplacian along border neighbors only) so hems read crisp!
  const bNbrs = new Map()
  for (const [k, cnt] of edgeCount) {
    if (cnt !== 1) continue
    const [u, w] = k.split('_').map(Number)
    if (!bNbrs.has(u)) bNbrs.set(u, [])
    if (!bNbrs.has(w)) bNbrs.set(w, [])
    bNbrs.get(u).push(w)
    bNbrs.get(w).push(u)
  }
  const bList = [...bNbrs.keys()]
  const bTmp = new Float32Array(bList.length * 3)

  const positions = new Float32Array(n * 3)
  const normals = new Float32Array(n * 3)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('normal', new T.BufferAttribute(normals, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geo.setIndex(outIdx)

  return {
    geo,
    positions,
    normals,
    srcVerts,
    offsets,
    isBorder,
    update(m, easeScale = 1) {
      const p = m.positions
      const nm = m.normals
      for (let i = 0; i < n; i++) {
        const s = srcVerts[i] * 3
        const d = offsets[i] * easeScale
        positions[i * 3] = p[s] + nm[s] * d
        positions[i * 3 + 1] = p[s + 1] + nm[s + 1] * d
        positions[i * 3 + 2] = p[s + 2] + nm[s + 2] * d
        normals[i * 3] = nm[s]
        normals[i * 3 + 1] = nm[s + 1]
        normals[i * 3 + 2] = nm[s + 2]
      }
      // Smooth jagged triangle teeth along open garment hems
      for (let pass = 0; pass < 3; pass++) {
        for (let k = 0; k < bList.length; k++) {
          const u = bList[k]
          const nb = bNbrs.get(u)
          if (!nb || nb.length < 2) {
            bTmp[k * 3] = positions[u * 3]
            bTmp[k * 3 + 1] = positions[u * 3 + 1]
            bTmp[k * 3 + 2] = positions[u * 3 + 2]
            continue
          }
          let ax = 0, ay = 0, az = 0
          for (const w of nb) { ax += positions[w * 3]; ay += positions[w * 3 + 1]; az += positions[w * 3 + 2] }
          const inv = 1 / nb.length
          bTmp[k * 3] = positions[u * 3] * 0.45 + ax * inv * 0.55
          bTmp[k * 3 + 1] = positions[u * 3 + 1] * 0.45 + ay * inv * 0.55
          bTmp[k * 3 + 2] = positions[u * 3 + 2] * 0.45 + az * inv * 0.55
        }
        for (let k = 0; k < bList.length; k++) {
          const u = bList[k]
          positions[u * 3] = bTmp[k * 3]
          positions[u * 3 + 1] = bTmp[k * 3 + 1]
          positions[u * 3 + 2] = bTmp[k * 3 + 2]
        }
      }
      geo.attributes.position.needsUpdate = true
      geo.attributes.normal.needsUpdate = true
      geo.computeBoundingSphere()
    },
    dispose() {
      geo.dispose()
    },
  }
}

// Build a clean angular ring of MHR vertex indices at a given neutral height y0.
function buildBodyRing(body, y0, count = 48, halfBand = 0.012, maxAbsX = 0.24) {
  const anchor = body.anchor
  const vCount = anchor.length / 3
  const cands = []
  for (let i = 0; i < vCount; i++) {
    const x = anchor[i * 3], y = anchor[i * 3 + 1], z = anchor[i * 3 + 2]
    if (Math.abs(y - y0) > halfBand || Math.abs(x) > maxAbsX) continue
    cands.push({ i, x, y, z, a: Math.atan2(x, z) })
  }
  const ring = new Int32Array(count)
  for (let k = 0; k < count; k++) {
    const targetA = (k / count) * Math.PI * 2 - Math.PI
    let best = cands[0]?.i ?? 0
    let bestScore = Infinity
    for (const c of cands) {
      let da = Math.abs(c.a - targetA)
      if (da > Math.PI) da = Math.PI * 2 - da
      const dy = Math.abs(c.y - y0) * 6.0
      const score = da + dy
      if (score < bestScore) {
        bestScore = score
        best = c.i
      }
    }
    ring[k] = best
  }
  return ring
}

// Real 3D flared / pleated skirt lofted dynamically from MHR's live posed waist ring.
function createSkirtLoft(body, {
  waistY = 1.038,
  length = 0.44,
  flare = 0.14,
  pleats = 0,
  pleatDepth = 0.016,
  rows = 12,
  segs = 56,
  easeMeters = 0.008,
} = {}) {
  const ring = buildBodyRing(body, waistY, segs, 0.014, 0.23)
  const stride = segs + 1
  const vCount = (rows + 1) * stride
  const positions = new Float32Array(vCount * 3)
  const uvs = new Float32Array(vCount * 2)
  const idx = []

  for (let r = 0; r <= rows; r++) {
    for (let s = 0; s <= segs; s++) {
      uvs[(r * stride + s) * 2] = (s / segs) * 2.5
      uvs[(r * stride + s) * 2 + 1] = r / rows
      if (r < rows && s < segs) {
        const a = r * stride + s
        const b = a + 1
        const c = a + stride
        const d = c + 1
        idx.push(a, c, b, b, c, d)
      }
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geo.setIndex(idx)

  // Sample thigh/knee center height for automatic pose clearance
  const leftKnee = body.landmarks.left.knee
  const rightKnee = body.landmarks.right.knee

  return {
    geo,
    update(m, easeScale = 1) {
      const p = m.positions
      const nm = m.normals
      const hScale = (m.values?.height ?? 173) / 172.6
      // Compute center of waist ring
      let cx = 0, cy = 0, cz = 0
      for (let s = 0; s < segs; s++) {
        const vi = ring[s] * 3
        cx += p[vi]; cy += p[vi + 1]; cz += p[vi + 2]
      }
      cx /= segs; cy /= segs; cz /= segs

      // Compute gentle leg-follow tilt in stride/contrapposto poses
      const lkx = p[leftKnee * 3], lkz = p[leftKnee * 3 + 2]
      const rkx = p[rightKnee * 3], rkz = p[rightKnee * 3 + 2]
      const legSpread = Math.abs(lkz - rkz) * 0.55 + Math.max(0, Math.abs(lkx - rkx) - 0.16) * 0.25

      for (let s = 0; s <= segs; s++) {
        const si = s % segs
        const vi = ring[si] * 3
        const wx = p[vi], wy = p[vi + 1], wz = p[vi + 2]
        const wnx = nm[vi], wnz = nm[vi + 2]
        const dx = wx - cx
        const dz = wz - cz
        const radLen = Math.hypot(dx, dz) || 1
        const rx = dx / radLen
        const rz = dz / radLen

        const theta = (si / segs) * Math.PI * 2
        const pleatWave = pleats > 0
          ? pleatDepth * (Math.abs(((theta * pleats) / (Math.PI * 2)) % 1 - 0.5) * 4 - 1)
          : 0.008 * Math.sin(theta * 10)

        for (let r = 0; r <= rows; r++) {
          const t = r / rows
          // Smooth hip-hugging upper flare opening cleanly over thighs & knees
          const hipBump = 0.022 * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.65)
          const extra = easeMeters * easeScale + (hipBump + flare * Math.pow(t, 1.05) + legSpread * t * 0.42) * hScale + pleatWave * (0.2 + 0.8 * t)
          const py = wy - length * t * hScale
          const px = wx + (rx * 0.65 + wnx * 0.35) * extra
          const pz = wz + (rz * 0.65 + wnz * 0.35) * extra
          const out = (r * stride + s) * 3
          positions[out] = px
          positions[out + 1] = py
          positions[out + 2] = pz
        }
      }
      geo.attributes.position.needsUpdate = true
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
    },
    dispose() {
      geo.dispose()
    },
  }
}

// Solid band ring accessory (Belt with metallic buckle / Choker around neck).
function createRingBand(body, { y0, halfBand = 0.014, maxAbsX = 0.24, height = 0.028, thickness = 0.006, segs = 48, buckle = false } = {}) {
  const ring = buildBodyRing(body, y0, segs, halfBand, maxAbsX)
  const stride = segs + 1
  const positions = new Float32Array(2 * stride * 3)
  const uvs = new Float32Array(2 * stride * 2)
  const idx = []

  for (let s = 0; s <= segs; s++) {
    uvs[s * 2] = s / segs * 4
    uvs[s * 2 + 1] = 0
    uvs[(stride + s) * 2] = s / segs * 4
    uvs[(stride + s) * 2 + 1] = 1
    if (s < segs) {
      const a = s, b = s + 1, c = stride + s, d = stride + s + 1
      idx.push(a, c, b, b, c, d)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geo.setIndex(idx)

  let buckleMesh = null
  let buckleGeo = null
  let buckleMat = null
  if (buckle) {
    buckleGeo = new T.BoxGeometry(0.044, height * 1.18, 0.011)
    buckleMat = new T.MeshStandardMaterial({ color: 0xc9b48a, metalness: 0.88, roughness: 0.24 })
    buckleMesh = new T.Mesh(buckleGeo, buckleMat)
    buckleMesh.name = 'Belt buckle'
    buckleMesh.castShadow = true
  }

  // Front-most vertex on the ring for buckle placement
  let frontS = 0
  let maxZ = -Infinity
  for (let s = 0; s < segs; s++) {
    const z = body.anchor[ring[s] * 3 + 2]
    if (z > maxZ) { maxZ = z; frontS = s }
  }

  return {
    geo,
    buckleMesh,
    update(m, easeScale = 1) {
      const p = m.positions
      const nm = m.normals
      const h = height * 0.5
      const d = thickness * easeScale
      for (let s = 0; s <= segs; s++) {
        const si = s % segs
        const vi = ring[si] * 3
        const x = p[vi] + nm[vi] * d
        const y = p[vi + 1] + nm[vi + 1] * d
        const z = p[vi + 2] + nm[vi + 2] * d
        const i0 = s * 3
        const i1 = (stride + s) * 3
        positions[i0] = x; positions[i0 + 1] = y + h; positions[i0 + 2] = z
        positions[i1] = x; positions[i1 + 1] = y - h; positions[i1 + 2] = z
      }
      geo.attributes.position.needsUpdate = true
      geo.computeVertexNormals()
      geo.computeBoundingSphere()

      if (buckleMesh) {
        const fvi = ring[frontS] * 3
        buckleMesh.position.set(
          p[fvi] + nm[fvi] * (d + 0.004),
          p[fvi + 1] + nm[fvi + 1] * (d + 0.004),
          p[fvi + 2] + nm[fvi + 2] * (d + 0.004)
        )
        buckleMesh.lookAt(
          buckleMesh.position.x + nm[fvi],
          buckleMesh.position.y,
          buckleMesh.position.z + nm[fvi + 2]
        )
      }
    },
    dispose() {
      geo.dispose()
      buckleGeo?.dispose()
      buckleMat?.dispose()
    },
  }
}

// Extruded rubber sole platform under left and right feet for real grounded shoes.
function createShoeSoles(body, thickness = 0.016) {
  const anchor = body.anchor
  const sides = []
  for (const sign of [1, -1]) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    let centerIdx = 0, bestD = Infinity
    for (let i = 0; i < anchor.length / 3; i++) {
      const x = anchor[i * 3], y = anchor[i * 3 + 1], z = anchor[i * 3 + 2]
      if (x * sign < 0.12 || y > 0.032) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
    }
    const cx = (minX + maxX) * 0.5
    const cz = (minZ + maxZ) * 0.5
    for (let i = 0; i < anchor.length / 3; i++) {
      const x = anchor[i * 3], y = anchor[i * 3 + 1], z = anchor[i * 3 + 2]
      if (x * sign < 0.12 || y > 0.032) continue
      const d = Math.hypot(x - cx, z - cz)
      if (d < bestD) { bestD = d; centerIdx = i }
    }
    // Rounded shoe sole capsule shape
    const w = (maxX - minX) * 0.56
    const len = (maxZ - minZ) * 0.54
    const shape = new T.Shape()
    shape.ellipse(0, 0, w, len, 0, Math.PI * 2, false, 0)
    const geo = new T.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 2 })
    geo.rotateX(Math.PI / 2)
    const mat = new T.MeshStandardMaterial({ color: 0x333036, roughness: 0.78, metalness: 0.04 })
    const mesh = new T.Mesh(geo, mat)
    mesh.name = sign > 0 ? 'Left sole' : 'Right sole'
    mesh.castShadow = true
    mesh.receiveShadow = true
    const heelVert = sign > 0 ? body.landmarks.left.heel : body.landmarks.right.heel
    const toeVert = sign > 0 ? body.landmarks.left.toeBig : body.landmarks.right.toeBig
    sides.push({ mesh, geo, mat, centerIdx, heelVert, toeVert, sign })
  }
  const tmpH = new T.Vector3()
  const tmpT = new T.Vector3()
  return {
    meshes: sides.map(s => s.mesh),
    update(m, isSneaker) {
      const p = m.positions
      for (const s of sides) {
        s.mat.color.set(isSneaker ? 0x45434a : 0x211c1b)
        const c = s.centerIdx * 3
        const hv = s.heelVert * 3
        const tv = s.toeVert * 3
        tmpH.set(p[hv], p[hv + 1], p[hv + 2])
        tmpT.set(p[tv], p[tv + 1], p[tv + 2])
        const yaw = Math.atan2(tmpT.x - tmpH.x, tmpT.z - tmpH.z)
        s.mesh.position.set(p[c], Math.max(thickness, Math.min(tmpH.y, tmpT.y) + 0.004), p[c + 2])
        s.mesh.rotation.set(0, yaw, 0)
      }
    },
    dispose() {
      for (const s of sides) { s.geo.dispose(); s.mat.dispose() }
    },
  }
}

export function createMomentumWardrobe(body) {
  const group = new T.Group()
  group.name = 'Momentum wardrobe'

  // Lazy-built geometry cache per garment id (reused seamlessly across preset switches)
  const builders = new Map()

  function getEntry(id) {
    if (builders.has(id)) return builders.get(id)
    const def = momentumGarmentMap[id]
    if (!def) return null

    const holder = new T.Group()
    holder.name = def.name
    const mat = makeGarmentMaterial(def.color, def.fabric, def.name)
    const parts = []

    if (id === 'skirt') {
      const loft = createSkirtLoft(body, { waistY: 1.028, length: 0.44, flare: 0.112, pleats: 0, easeMeters: 0.008 })
      const mesh = new T.Mesh(loft.geo, mat)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.name = def.name
      holder.add(mesh)
      parts.push(loft)
    } else if (id === 'pleated-skirt') {
      const loft = createSkirtLoft(body, { waistY: 1.028, length: 0.39, flare: 0.105, pleats: 18, pleatDepth: 0.013, rows: 10, segs: 96, easeMeters: 0.009 })
      const mesh = new T.Mesh(loft.geo, mat)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.name = def.name
      holder.add(mesh)
      parts.push(loft)
    } else if (id === 'dress') {
      const pred = predicateFor('dress', body.regions)
      const bodice = extractSubmesh(body, pred, 0.007, 0.002)
      const bMesh = new T.Mesh(bodice.geo, mat)
      bMesh.castShadow = bMesh.receiveShadow = true
      bMesh.name = 'Dress bodice'
      const skirt = createSkirtLoft(body, { waistY: 1.026, length: 0.48, flare: 0.125, pleats: 0, easeMeters: 0.0075 })
      const sMesh = new T.Mesh(skirt.geo, mat)
      sMesh.castShadow = sMesh.receiveShadow = true
      sMesh.name = 'Dress skirt'
      holder.add(bMesh, sMesh)
      parts.push(bodice, skirt)
    } else if (id === 'belt') {
      const band = createRingBand(body, { y0: 1.026, height: 0.030, thickness: 0.013, buckle: true })
      const mesh = new T.Mesh(band.geo, mat)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.name = def.name
      holder.add(mesh)
      if (band.buckleMesh) holder.add(band.buckleMesh)
      parts.push(band)
    } else if (id === 'choker') {
      const band = createRingBand(body, { y0: 1.468, halfBand: 0.009, maxAbsX: 0.09, height: 0.015, thickness: 0.004, segs: 36, buckle: false })
      const mesh = new T.Mesh(band.geo, mat)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.name = def.name
      holder.add(mesh)
      parts.push(band)
    } else {
      const pred = predicateFor(id, body.regions)
      if (!pred) return null
      const easeM = (def.ease || 6) * 0.001
      const sub = extractSubmesh(body, pred, easeM, 0.0018)
      const mesh = new T.Mesh(sub.geo, mat)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.name = def.name
      holder.add(mesh)
      parts.push(sub)

      if (id === 'sneakers' || id === 'boots') {
        const soles = createShoeSoles(body, id === 'boots' ? 0.022 : 0.015)
        for (const sm of soles.meshes) holder.add(sm)
        parts.push({ update: m => soles.update(m, id === 'sneakers'), dispose: () => soles.dispose() })
      }
    }

    group.add(holder)
    const entry = { id, def, holder, mat, parts, currentFabric: def.fabric, currentColor: def.color }
    builders.set(id, entry)
    return entry
  }

  function applyMaterial(entry, color, fabricId, clay) {
    if (fabricId !== entry.currentFabric) {
      entry.currentFabric = fabricId
      const fdef = momentumFabrics.find(f => f.id === fabricId) || momentumFabrics[0]
      entry.mat.roughness = fdef.roughness
      entry.mat.metalness = fdef.metalness
      entry.mat.sheen = fdef.sheen
      entry.mat.sheenRoughness = fdef.id === 'satin' ? 0.28 : 0.65
      entry.mat.bumpMap = getFabricBump(fdef.id)
      entry.mat.bumpScale = fdef.bump
      entry.mat.needsUpdate = true
    }
    if (clay) {
      entry.mat.color.set('#5e5d64')
    } else {
      entry.mat.color.set(color)
      entry.mat.sheenColor.set(color).lerp(new T.Color('#ffffff'), fabricId === 'satin' ? 0.42 : 0.20)
    }
    entry.currentColor = color
  }

  function update(m, look = {}) {
    const dressed = look.clothing !== false
    const wire = look.shade === 'wire'
    const clay = look.shade === 'clay' || look.shade === 'rig'
    const items = Array.isArray(look.mhrWardrobe) ? look.mhrWardrobe : []

    let coversTop = false
    let coversBottom = false
    const activeIds = new Set()

    for (const [, entry] of builders) entry.holder.visible = false

    if (dressed && !wire && items.length) {
      for (const item of items) {
        if (!item?.visible || !momentumGarmentMap[item.id]) continue
        const entry = getEntry(item.id)
        if (!entry) continue
        activeIds.add(item.id)
        entry.holder.visible = true
        const color = item.color || entry.def.color
        const fabric = item.fabric || entry.def.fabric
        applyMaterial(entry, color, fabric, clay)
        const easeScale = clamp((item.ease ?? entry.def.ease) / Math.max(1, entry.def.ease), 0.35, 2.4)
        for (const part of entry.parts) part.update(m, easeScale)
        if (entry.def.coversTop) coversTop = true
        if (entry.def.coversBottom) coversBottom = true
      }
    }

    group.visible = activeIds.size > 0
    return { coversTop, coversBottom, activeCount: activeIds.size }
  }

  function dispose() {
    for (const [, entry] of builders) {
      for (const part of entry.parts) part.dispose()
      entry.mat.dispose()
    }
    builders.clear()
    group.removeFromParent()
  }

  return { group, update, dispose }
}
