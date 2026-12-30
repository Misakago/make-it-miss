import type { Frame,Policy } from '../contract'
import type { Experiment,Evaluation,TestPair } from './experiment'
import type { Intervention } from './track'

export type ToLab = { id:number } & (
  {kind:'load'; spec:Experiment} |
  {kind:'advance'; ticks:number; changes:Intervention[]} |
  {kind:'validate'; spec:Experiment; candidate:Policy} |
  {kind:'record'; spec:Experiment}
)
export type FromLab = { id:number } & (
  {kind:'frames'; frames: Frame[]} |
  {kind:'pair'; pair:TestPair} | {kind:'evaluated'; evaluation:Evaluation; frames: Frame[]} |
  {kind:'error'; error:string}
)
