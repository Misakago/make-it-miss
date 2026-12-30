// Soundtrack mix for the two program edits. The released MP4s include the
// finished mix. All original recordings and generation metadata stay local.
import {spawnSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'

const transfer=process.argv.includes('--transfer')
const narration=!transfer&&!process.argv.includes('--clean')
const path='.render/rewrite/'+(transfer?'transfer/':'')
const basename=transfer?'same-rule':narration?'one-miss':'one-miss-music'
const length=transfer?12:16
mkdirSync('out/v2',{recursive:true})
function ffmpeg(args,quiet=true) {
  const p=spawnSync('ffmpeg',['-nostdin','-hide_banner','-nostats','-y',...(quiet?['-v','error']:[]),...args],{
    windowsHide:true,encoding:'utf8',maxBuffer:8e6})
  if(p.status!==0)throw Error(p.stderr||'ffmpeg unavailable')
  return p.stderr
}

const sources=transfer?['pulse','clicks','cup','servo']:['cue','clicks','cup','servo',...(narration?['take2']:[])]
const pieces=[]
// Times in seconds. The first transient is offset a few ms from the edit to
// leave a small safety margin for AAC priming and devices that ramp in.
function cue(stem,from,to,start,level,r=1,attack=.004,tail=.035,fx=''){
  const duration=(to-from)/r
  const chain=[
    'atrim=start='+from+':end='+to,'asetpts=PTS-STARTPTS',
    'asetrate='+Math.round(48000*r),'aresample=48000',fx,
    'afade=t=in:st=0:d='+attack,'afade=t=out:st='+Math.max(0,duration-tail)+':d='+tail,
    'volume='+level+'dB','adelay='+Math.round(48000*start)+'S:all=1']
  pieces.push({stem,filter:chain.filter(Boolean).join(',')})
}

const left='pan=stereo|c0=c0|c1=0.48*c1'
const right='pan=stereo|c0=0.48*c0|c1=c1'
function tap(start,level=-6,r=1,fx=''){cue('clicks',1.54,1.807,start-.042/r,level,r,.002,.04,fx)}
function thunk(start,level=-4,r=1,fx=''){cue('cup',.054,.624,start-.064/r,level,r,.008,.084,fx)}
function tick(start,level=-6,r=1,fx=''){cue('clicks',5.843,6.12,start-.059/r,level,r,.002,.051,fx)}
if(transfer){
  cue('pulse',0,12,0,-4.5,1,.004,.036)
  cue('servo',.11,1.26,.01,1.7,1.5,.02,.135)
  thunk(1.07,-1,1.05)
  cue('servo',.105,1.17,2.071,3.3,1.27,.04,.088,left)
  tap(2.44,-3,1.06,left)
  cue('servo',.106,1.25,2.62,3.3,1.3,.055,.15,right)
  tick(3,-2,1.21,right)
  cue('cup',.965,1.407,3.485,-2.5,1.1,.004,.039,left)
  thunk(4.318,-.85,1.016,right)
  tick(4.792,-4,.9,left)
  tap(5.49,-3,1.15)
  cue('servo',.115,1.37,5.565,3.2,1.34,.028,.18,right)
  tick(6.11,-1,1.14,right)
  thunk(7.37,-1,.982,right)
  tick(7.916,-5,.81)
  for(const [i,t] of [9.001,9.141,9.295,9.446,9.588].entries())tick(t,-3.5,1+.12*i)
}else{
  // Let the instrumental step forward during the silent, synced throw.
  cue('cue',0,16,0,narration?-8:-3.2,1,.004,.036,narration?
    "volume='1+0.80*clip((t-10.42)/.25,0,1)*clip((12.28-t)/.28,0,1)':eval=frame":'')
  if(narration)cue('take2',0,16,0,11.2,1,.012,.065,
    'highpass=f=90,equalizer=f=3300:t=q:w=1.1:g=1.2,acompressor=threshold=0.095:ratio=2.4:attack=5:release=95:makeup=1.17')
  // Ball ricochet, the two edits, then the identical retry.
  cue('servo',.105,1.03,.015,-1,1.64,.02,.14)
  thunk(.781,-3,1.12)
  tick(1.509,-8,.91)
  tap(1.921,-9,1.37)
  for(const [i,t] of [2.078,2.202,2.286,2.385,2.508].entries())tick(t,-14,1.68-.06*i)
  tap(2.641,-8,1.16)
  cue('servo',.086,1.74,3.428,.35,1.52,.027,.173)
  tick(3.979,-6,1.01)
  thunk(5.097,-3.1,.944)
  // Run both solutions on the training start before revealing the wall.
  cue('servo',.108,1.404,5.512,.48,1.54,.038,.16)
  tick(5.72,-6,1.11)
  thunk(6.877,-4.1,1.035,left)
  thunk(6.877,-4.1,1.035,right)
  cue('servo',.128,1.485,7.61,1.1,1.82,.024,.127)
  tick(7.832,-5,.85)
  tick(8.36,-5.7,1.32)
  thunk(8.946,-3.2,1.1)
  cue('servo',.105,1.954,9.22,.61,1.8,.029,.197,'areverse')
  tick(9.985,-6,1.22)
  // Close perspective. Pan towards each gripper, rim, then the table.
  cue('servo',.111,1.242,10.522,1.9,1.23,.02,.13,right)
  cue('servo',.102,1.24,10.896,1.7,1.21,.02,.153,left)
  tick(10.936,-4,1.12,right)
  tap(11.37,-5,.94,left)
  thunk(12.023,-2,1.11,right)
  cue('cup',.964,1.354,12.16,-4,.94,.004,.054,left)
  thunk(12.827,-4,.87,left)
  tick(14.25,-4.4,1.14)
}
const args=sources.flatMap(stem=>['-i',(stem==='cue'||stem==='take2'?'.render/rewrite/':'.render/film/')+stem+'.wav'])
const lines=[]
const name=i=>'[s'+i+']'
for (const [index,stem] of sources.entries()){
  const outputs=pieces.map((p,i)=>p.stem===stem?name(i):'').filter(Boolean)
  lines.push('['+index+':a]asplit='+outputs.length+outputs.join(''))
}
for(const [i,p] of pieces.entries())lines.push(name(i)+p.filter+'[q'+i+']')
const sum=pieces.map((_,i)=>'[q'+i+']').join('')
lines.push(sum+'amix=inputs='+pieces.length+':normalize=0:dropout_transition=0,'+
 'apad,atrim=0:'+length+',afade=t=out:st='+(length-.032)+':d=0.032,highpass=f=33,'+
 'alimiter=limit='+.645+':attack=3:release=48:level=0:latency=1[mix]')
const tmp=path+basename+'.wav'
ffmpeg([...args,'-filter_complex',lines.join(';'),'-map','[mix]','-c:a','pcm_f32le',tmp])
const target='loudnorm=I=-14:LRA=8:TP='+'-1.85'
function level(input){
 const log=ffmpeg(['-i',input,'-vn','-af',target+':print_format=json','-f','null','-'],false)
 return JSON.parse(log.slice(log.lastIndexOf('{'),log.lastIndexOf('}')+1))
}
const p=level(tmp)
const normalize=target+':measured_I='+p.input_i+':measured_TP='+p.input_tp+':measured_LRA='+p.input_lra+
  ':measured_thresh='+p.input_thresh+':offset='+p.target_offset+':linear=true,aresample=48000,atrim=end_sample='+(length*48000)
const final='out/v2/'+basename+'.mp4'
const picture=path+'picture.mp4'
ffmpeg(['-i',picture,'-i',tmp,'-map','0:v','-map','1:a','-c:v','copy','-c:a','aac',
 '-af',normalize,'-ar','48000','-ac','2','-b:a','256k','-cutoff','17200','-map_metadata','-1','-t',String(length),'-movflags','+faststart',final])
const loud=level(final)
console.log(final,'integrated',loud.input_i,'LUFS / true peak',loud.input_tp,'dBTP / range',loud.input_lra,'LU')
assert.ok(Math.abs(Number(loud.input_i)+14)<1&&Number(loud.input_tp)<-.6)
ffmpeg(['-xerror','-i',final,'-f','null','-'])
