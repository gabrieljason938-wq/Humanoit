import {builtInBodies} from '../content/body-presets.js'
import {momentumPresetCategories,momentumPresetNames,momentumPresetOrder,momentumPresetRecord} from '../body/presets.js'
// Keep the saved ID stable. The launcher reads this without loading either rig.
export const names=Object.freeze({
  ...momentumPresetNames,
  ...Object.fromEntries(builtInBodies.map(({id,name})=>[id,name]))
})
export const order=Object.freeze(Object.keys(Object.fromEntries(builtInBodies.map(({id,name})=>[id,name]))))
export const bodyPreset=id=>builtInBodies.find(p=>p.id===id)
export const presetsFor=engine=>engine==='epic'?order:engine==='momentum'?momentumPresetOrder:[]
export const presetCategories=engine=>engine==='momentum'?momentumPresetCategories:[]
export const presetMeta=(id,engine)=>{
  if(engine==='momentum')return momentumPresetRecord(id)
  const item=bodyPreset(id)
  return item?{id:item.id,name:item.name,category:item.id==='evan'?'Male':item.id==='anime'?'Stylized':'Female',origin:'MetaHuman',description:item.name+' (requires Epic MetaHuman character pack)'}:undefined
}
// Blend sources use the base solver without post-fit contours or posing.
// Keep derived cards in the gallery and Compare, out of this donor list.
export const donorsFor=engine=>presetsFor(engine).filter(id=>!bodyPreset(id)?.base)
export const defaultPresetFor=engine=>presetsFor(engine)[0]
export const engines={epic:'MetaHuman',momentum:'Momentum'}
