import manifest from '../../experiments/film-test/manifest.json'
import { type Scenario } from './track'
import {type Experiment} from './experiment'
import {parsePolicy} from '../policy'
import {preset} from './challenges'
import {validScene} from './share'

export const names={before:'Original rule',after:'Fitted rule',hand:'Handwritten'} as const
export type Rule=keyof typeof names
export type Shot={n:number;rule:Rule}
export type RuleName=typeof names[Rule]

// This module reads registered inputs only. Outcomes stay in the Results view.
// n = 0 is the selected demo and is deliberately outside the 120 scored trials.
const scenarios=manifest.scenes.map(({scenario,id},i)=>{
  const input=scenario as Scenario
  if(Number(id)!==i+1||!validScene(input))throw Error('Invalid registered input')
  return input
})
export const registry=scenarios.map(({track,speed},i)=>({n:i+1,track,speed}))
export function requestedShot(params:URLSearchParams):Shot|undefined{
  const raw=params.get('shot')
  const rule=params.get('rule')??'after'
  if(!raw||!Object.hasOwn(names,rule))return
  const n=raw==='film'?0:/^[1-9]\d{0,2}$/.test(raw)?Number(raw):-1
  if(n<0||n>registry.length)return
  return {n,rule:rule as Rule}
}
export function recorded({n,rule}:Shot):Experiment{
  if(!Number.isInteger(n)||n<0||n>registry.length||!Object.hasOwn(names,rule))throw Error('Invalid registered input')
  const scenario=n===0?preset('trick','en').scenario:scenarios[n-1]
  return {scenario:structuredClone(scenario),policy:parsePolicy(structuredClone(manifest.policies[rule]))}
}
