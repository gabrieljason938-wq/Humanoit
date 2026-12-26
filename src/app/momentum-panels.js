// Interactive Momentum Human Rig panels matching Humanoit's native design system:
//   - Face & Hair (eyes, iris size/brightness, brows, lashes, lips, 3D hair, expressions)
//   - Clothing Outfit (layers, visibility, color, fabric PBR, fit ease, remove)
//   - Clothing Library (13 real 3D garments across Tops, Bottoms, Dresses, Footwear, Accessories)
import {
  momentumBrowStyles,
  momentumExpressions,
  momentumEyeColors,
} from '../studio/momentum-portrait.js'
import {
  momentumHairColors,
  momentumHairStyles,
} from '../studio/momentum-hair.js'
import {
  garmentDefaults,
  momentumFabrics,
  momentumGarmentCatalog,
  momentumGarmentCategories,
  momentumGarmentMap,
} from '../studio/momentum-wardrobe.js'
import {
  attr,
  button,
  div,
  h,
  icon,
  info,
  pressed,
  section,
  select,
  slider,
  span,
  titleRow,
  toggle,
  tool,
} from './ui.js'

const lipSwatches = ['#c98680', '#b56368', '#a65d58', '#96474f', '#7d3842', '#b87662', '#8f5852', '#d2938d']
const garmentSwatches = ['#23262e', '#3b4252', '#d8d5d0', '#4d5b54', '#324259', '#5c3c4f', '#6b3f4e', '#2a2220', '#7e6a56', '#8c3b46']

function swatchRow(colors, current, onPick, label) {
  const row = attr(div('mhr-swatch-row'), { role: 'group', 'aria-label': label })
  for (const hex of colors) {
    const sw = h('button', 'mhr-swatch')
    sw.type = 'button'
    sw.style.backgroundColor = hex
    sw.title = hex
    attr(sw, { 'aria-label': `${label} ${hex}`, 'aria-pressed': String((current || '').toLowerCase() === hex.toLowerCase()) })
    sw.onclick = () => onPick(hex)
    row.append(sw)
  }
  const custom = attr(h('input', 'mhr-color-input'), { type: 'color', value: /^#[0-9a-f]{6}$/i.test(current || '') ? current : '#444444', 'aria-label': `Custom ${label}` })
  custom.oninput = () => onPick(custom.value)
  row.append(custom)
  return row
}

function chipGrid(items, current, onPick, label) {
  const grid = attr(div('mhr-chip-grid'), { role: 'group', 'aria-label': label })
  for (const item of items) {
    const active = current === item.id
    const btn = pressed(h('button', 'mhr-chip', item.label), active)
    btn.type = 'button'
    btn.onclick = () => onPick(item.id)
    grid.append(btn)
  }
  return grid
}

export function momentumFaceHairPanel(ctx) {
  const panel = div('param-body mhr-panel')
  const look = ctx.s.look
  const setLook = (fn, phase = 'commit') => ctx.edit(s => {
    fn(s.look)
    s.look.shade = 'studio'
  }, phase, { panel: phase === 'commit' })

  const eyeGroup = div('stack',
    swatchRow(momentumEyeColors.map(e => e.hex), look.mhrEyeColor || '#5c3a21', hex => setLook(l => { l.mhrEyeColor = hex }), 'Eye color'),
    slider(ctx, { label: 'Iris size', min: 85, max: 122, step: 1, unit: '%' },
      () => Math.round((ctx.s.look.mhrIrisSize ?? 1) * 100),
      (v, phase) => setLook(l => { l.mhrIrisSize = v * 0.01 }, phase)),
    slider(ctx, { label: 'Iris brightness', min: 70, max: 140, step: 1, unit: '%' },
      () => Math.round((ctx.s.look.mhrIrisBright ?? 1) * 100),
      (v, phase) => setLook(l => { l.mhrIrisBright = v * 0.01 }, phase))
  )

  const browGroup = div('stack',
    chipGrid(momentumBrowStyles, look.mhrBrowStyle || 'natural', id => setLook(l => { l.mhrBrowStyle = id }), 'Eyebrow style'),
    swatchRow(momentumHairColors, look.mhrBrowColor || look.hairColor || '#302328', hex => setLook(l => { l.mhrBrowColor = hex }), 'Brow color'),
    slider(ctx, { label: 'Brow density', min: 0, max: 100, step: 1, unit: '%' },
      () => ctx.s.look.mhrBrowDensity ?? 78,
      (v, phase) => setLook(l => { l.mhrBrowDensity = v }, phase)),
    slider(ctx, { label: 'Lash fullness', min: 0, max: 100, step: 1, unit: '%' },
      () => ctx.s.look.mhrLashFullness ?? 55,
      (v, phase) => setLook(l => { l.mhrLashFullness = v }, phase))
  )

  const lipGroup = div('stack',
    swatchRow(lipSwatches, look.mhrLipColor || '#b5726d', hex => setLook(l => { l.mhrLipColor = hex }), 'Lip tint color'),
    slider(ctx, { label: 'Lip tint', min: 0, max: 100, step: 1, unit: '%' },
      () => ctx.s.look.mhrLipStrength ?? 40,
      (v, phase) => setLook(l => { l.mhrLipStrength = v }, phase))
  )

  const hairGroup = div('stack',
    toggle('Show hair', look.showHair !== false, on => setLook(l => { l.showHair = on })),
    chipGrid(momentumHairStyles, look.mhrHairStyle || 'none', id => setLook(l => {
      l.mhrHairStyle = id
      if (id !== 'none') l.showHair = true
    }), 'Hairstyle'),
    swatchRow(momentumHairColors, look.hairColor || '#302328', hex => setLook(l => { l.hairColor = hex }), 'Hair color')
  )

  const exprGroup = div('stack',
    chipGrid(momentumExpressions, look.mhrExpression || 'calm', id => ctx.edit(s => {
      s.look.mhrExpression = id
    }, 'commit', { panel: true }), 'Facial expression'),
    info('Drives MHR v1.2.2 facial blendshapes directly on the head rig.')
  )

  panel.append(
    section(ctx, 'Hair', [hairGroup]),
    section(ctx, 'Eyes', [eyeGroup]),
    section(ctx, 'Brows & Lashes', [browGroup]),
    section(ctx, 'Lips', [lipGroup]),
    section(ctx, 'Expression', [exprGroup])
  )
  return panel
}

function addOrReplaceGarment(wardrobe, id) {
  const def = momentumGarmentMap[id]
  if (!def) return wardrobe
  const next = Array.isArray(wardrobe) ? wardrobe.map(i => ({ ...i })) : []
  const existingIdx = next.findIndex(i => i.id === id)
  if (existingIdx >= 0) {
    next[existingIdx].visible = true
    return next
  }
  // Remove conflicting slot garments cleanly (e.g. skirt vs trousers, dress vs top/bottom)
  const filtered = next.filter(item => {
    const other = momentumGarmentMap[item.id]
    if (!other) return false
    if (def.slot === 'dress') return other.slot !== 'top' && other.slot !== 'bottom' && other.slot !== 'dress'
    if (def.slot === 'top' || def.slot === 'bottom') {
      return other.slot !== def.slot && other.slot !== 'dress'
    }
    return other.slot !== def.slot
  })
  filtered.push(garmentDefaults(id))
  return filtered
}

export function momentumClothingOutfitPanel(ctx) {
  const panel = div('param-body garment-inspector mhr-panel')
  const items = Array.isArray(ctx.s.look.mhrWardrobe) ? ctx.s.look.mhrWardrobe : []
  const header = div('garment-header stack',
    titleRow('Layers', button('Add garment', () => ctx.switchSub('Library'), 'Plus', 'primary small'))
  )

  if (!items.length) {
    header.append(info('No 3D garments worn yet. Open Library to add tops, bottoms, dresses, footwear, or accessories.'))
    panel.append(header)
    return panel
  }

  if (ctx.s.look.clothing === false || ctx.s.look.shade !== 'studio') {
    header.append(button('Show clothing', () => ctx.edit(s => {
      s.look.clothing = true
      s.look.shade = 'studio'
    }, 'commit', { panel: true }), 'Eye', 'secondary fill'))
  }

  const list = div('mhr-garment-layers')
  for (const item of items) {
    const def = momentumGarmentMap[item.id]
    if (!def) continue
    const card = div('mhr-layer-card')
    const head = div('mhr-layer-head',
      span('mhr-layer-swatch'),
      span('mhr-layer-title', def.name),
      span('mhr-layer-cat', def.category),
      tool(item.visible !== false ? 'Eye' : 'EyeOff', item.visible !== false ? 'Hide garment' : 'Show garment', () => ctx.edit(s => {
        s.look.mhrWardrobe = (s.look.mhrWardrobe || []).map(g => g.id === item.id ? { ...g, visible: !(g.visible !== false) } : g)
      }, 'commit', { panel: true })),
      tool('Trash2', 'Remove ' + def.name, () => ctx.edit(s => {
        s.look.mhrWardrobe = (s.look.mhrWardrobe || []).filter(g => g.id !== item.id)
      }, 'commit', { panel: true }))
    )
    head.firstElementChild.style.backgroundColor = item.color || def.color

    const body = div('mhr-layer-body stack',
      swatchRow(garmentSwatches, item.color || def.color, hex => ctx.edit(s => {
        s.look.mhrWardrobe = (s.look.mhrWardrobe || []).map(g => g.id === item.id ? { ...g, color: hex } : g)
        s.look.clothing = true
        s.look.shade = 'studio'
      }, 'commit', { panel: true }), def.name + ' color'),
      select('Fabric', momentumFabrics.map(f => [f.id, f.label]), item.fabric || def.fabric, fab => ctx.edit(s => {
        s.look.mhrWardrobe = (s.look.mhrWardrobe || []).map(g => g.id === item.id ? { ...g, fabric: fab } : g)
        s.look.clothing = true
      }, 'commit', { panel: true })),
      slider(ctx, { label: 'Fit ease', min: 2, max: 20, step: 1, unit: 'mm' },
        () => {
          const cur = (ctx.s.look.mhrWardrobe || []).find(g => g.id === item.id)
          return cur?.ease ?? def.ease
        },
        (v, phase) => ctx.edit(s => {
          s.look.mhrWardrobe = (s.look.mhrWardrobe || []).map(g => g.id === item.id ? { ...g, ease: v } : g)
          s.look.clothing = true
        }, phase, { panel: false }))
    )
    card.append(head, body)
    list.append(card)
  }

  panel.append(header, list)
  return panel
}

export function momentumClothingLibraryPanel(ctx) {
  const panel = div('param-body garment-inspector mhr-panel')
  let activeCat = ctx.mhrGarmentCat || 'All'
  let query = ''

  const searchInput = attr(h('input'), { placeholder: 'Find a garment', type: 'search', 'aria-label': 'Search garments' })
  const search = div('search', icon('Search', 15), searchInput)
  const strip = attr(div('library-categories'), { role: 'group', 'aria-label': 'Garment categories' })
  const grid = div('mhr-garment-grid')

  function render() {
    grid.replaceChildren()
    const equipped = new Set((ctx.s.look.mhrWardrobe || []).filter(i => i.visible !== false).map(i => i.id))
    const q = query.trim().toLowerCase()
    const rows = momentumGarmentCatalog.filter(g => {
      if (activeCat !== 'All' && g.category !== activeCat) return false
      if (q && !(g.name + ' ' + g.category + ' ' + g.fabric + ' ' + g.id).toLowerCase().includes(q)) return false
      return true
    })
    for (const def of rows) {
      const active = equipped.has(def.id)
      const swatch = div('mhr-garment-tile-icon', span('mhr-tile-dot'))
      swatch.firstElementChild.style.backgroundColor = def.color
      const label = def.name
      const meta = span('mhr-garment-tile-meta', def.category + ' · ' + def.fabric)
      const badge = active ? span('mhr-garment-tile-badge', 'Wearing') : span('mhr-garment-tile-add', icon('Plus', 13))
      const btn = pressed(attr(h('button', 'mhr-garment-tile', swatch, div('mhr-garment-tile-text', span('mhr-garment-tile-name', label), meta), badge), { 'aria-label': 'Wear ' + label }), active)
      btn.type = 'button'
      btn.onclick = () => ctx.edit(s => {
        s.look.mhrWardrobe = addOrReplaceGarment(s.look.mhrWardrobe, def.id)
        s.look.clothing = true
        s.look.shade = 'studio'
      }, 'commit', { panel: true })
      grid.append(btn)
    }
    if (!grid.childElementCount) {
      grid.append(div('empty', icon('Shirt', 24), span('', 'No matching garments')))
    }
  }

  for (const cat of momentumGarmentCategories) {
    const chip = pressed(h('button', 'preset-cat-pill', cat), activeCat === cat)
    chip.type = 'button'
    chip.onclick = () => {
      activeCat = cat
      ctx.mhrGarmentCat = cat
      for (const b of strip.children) pressed(b, b === chip)
      render()
    }
    strip.append(chip)
  }

  searchInput.oninput = () => { query = searchInput.value; render() }
  render()

  panel.append(
    div('garment-header stack',
      titleRow('3D Wardrobe Library', button('View layers', () => ctx.switchSub('Outfit'), 'Layers', 'secondary small')),
      search,
      strip
    ),
    grid,
    info('All garments are procedural MIT 3D meshes fitted live to MHR proportions and poses.')
  )
  return panel
}
