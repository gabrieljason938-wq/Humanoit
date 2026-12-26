import {decodeSolver} from './decode-solver.js'
import tables from '../epic/tables.js'
import {direct,readComponent,workerPose} from '../character/direct.js'

const momentumOnly=import.meta.env?.HUMANOIT_DEFAULT_ENGINE==='momentum'&&
  typeof location!=='undefined'&&new URLSearchParams(location.search).get('engine')!=='epic'
const empty={drivers:[],twists:{},count:0,rows:[],columns:[],basis:null,packed:null,predictor:null}
const data=momentumOnly?empty:!direct?decodeSolver(tables['posing/solver-data.js']):typeof DedicatedWorkerGlobalScope!=='undefined'?workerPose():await readComponent('pose')
export const {drivers,twists,count,rows,columns,basis,packed,predictor}=data
