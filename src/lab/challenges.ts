import { challenge,initialScenario } from './track'
import type { Experiment } from './experiment'
import { localPolicy,localSamples,parsePolicy } from '../policy'
import learning from '../../experiments/learning.json'
import type { Locale } from '../i18n'

export const challenges={
  clock:['Beat the clock','Start with a miss. Test an AI-written change to the release rule.'],
  speed:['Speed change','The cup speeds up just before release. Try the local repair.'],
  nudge:['Knock it loose','A sideways push moves the ball. Can the arm find it again?'],
  slip:['Slip and recover','The ball slips. A wall rises. Watch the arm try again.'],
  duet:['Double drop','Red to white, then orange to blue. One program, two targets.'],
  bend:['The missing window','Try one of the seven failures from the 240 paired trials.'],
} as const
export type Challenge=keyof typeof challenges
export const isChallenge=(id:unknown):id is Challenge=>typeof id==='string'&&Object.hasOwn(challenges,id)

export function preset(id:Challenge,locale:Locale):Experiment{
  const scenario=id==='bend'?challenge(2008889042,'bend'):initialScenario()
  switch(id){
    case 'speed':scenario.events.push({kind:'speed',tick:282,speed:.55});break
    case 'nudge':scenario.events.push({kind:'nudge',tick:15});break
    case 'slip':scenario.events.push({kind:'slip',tick:95},{kind:'barrier',tick:99,up:true});break
  }
  const policy=id==='duet'?localPolicy(localSamples(locale)[5]):
    parsePolicy(id==='clock'?learning.request.previous:learning.repair.policy)
  return {scenario,policy}
}
