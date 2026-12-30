import { challenge,initialScenario } from './track'
import type { Experiment } from './experiment'
import { localPolicy,localSamples,parsePolicy } from '../policy'
import learning from '../../experiments/learning.json'
import type { Locale } from '../i18n'
import {tossPolicy} from '../policy/toss'
import {practicePolicy} from '../policy/practice'

export const challenges={
  trick:['Trick shot','Lose the grip, clear a wall and throw across two moving lanes.'],
  learn:['Teach the throw','Start with one miss. Learn a timing rule, then try it with two balls.'],
  gauntlet:['The gauntlet','Recover a slip. Clear the wall. Score twice in two moving cups.'],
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
    case 'learn':return {scenario:{...scenario,twin:true,track:'wave',speed:.65},policy:practicePolicy()}
    case 'trick':
    case 'gauntlet':{
      scenario.twin=true
      scenario.speed=.65
      scenario.events.push({kind:'slip',tick:95},{kind:'barrier',tick:313,up:true})
      if(id==='trick'){
        scenario.track='wave'
        scenario.events.push({kind:'reverse',tick:844})
        const policy=tossPolicy([{ball:'orange',cup:'blue'},{ball:'red',cup:'white',motion:'toss'}])
        return {scenario,policy}
      }
      const policy=parsePolicy({...learning.repair.policy,steps:[{ball:'orange',cup:'blue'},{ball:'red',cup:'white'}]})
      return {scenario,policy}
    }
    case 'speed':scenario.events.push({kind:'speed',tick:282,speed:.55});break
    case 'nudge':scenario.events.push({kind:'nudge',tick:15});break
    case 'slip':scenario.events.push({kind:'slip',tick:95},{kind:'barrier',tick:99,up:true});break
  }
  const policy=id==='duet'?localPolicy(localSamples(locale)[5]):
    parsePolicy(id==='clock'?learning.request.previous:learning.repair.policy)
  return {scenario,policy}
}
