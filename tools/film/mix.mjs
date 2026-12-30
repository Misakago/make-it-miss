// Original instrumental and foley. Run from the project root after rendering.
import {spawnSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'

const path='.render/film/'
mkdirSync('out',{recursive:true})
function ffmpeg(args,quiet=true) {
  const p=spawnSync('ffmpeg',['-nostdin','-hide_banner','-nostats','-y',...(quiet?['-v','error']:[]),...args],{
    windowsHide:true,encoding:'utf8',maxBuffer:8e6})
  if(p.status!==0)throw Error(p.stderr||'ffmpeg unavailable')
  return p.stderr
}
const comparison=process.argv.includes('--contrast')
const sources=[comparison?'pulse':'score','clicks','cup','servo']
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
const length=comparison?7.5:12
if(comparison){
  const left='pan=stereo|c0=c0|c1=0.58*c1'
  const right='pan=stereo|c0=0.58*c0|c1=c1'
  cue('pulse',4,12,0,-3.8,16/15,.004,.086)
  cue('servo',.11,1.13,.027,1.2,1.37,.017,.108,left)
  cue('clicks',.232,.47,.608,-1.2,1.02,.004,.026,left)
  cue('servo',.156,1.25,1.139,1.2,1.22,.045,.14,right)
  cue('clicks',1.544,1.828,1.835,-.5,1.04,.004,.032,right)
  cue('cup',.968,1.51,3.445,.73,1.02,.004,.04,left)
  cue('clicks',5.055,5.246,4.176,-2,.87,.002,.036,left)
  cue('clicks',3.434,3.621,4.833,-.28,1.15,.004,.033,right)
  cue('cup',.056,.60,5.121,1.1,.94,.005,.05,right)
  cue('clicks',8,8.317,5.761,-1.7,.88)
  cue('clicks',2.862,3.07,5.919,-3.7,1.19)
  cue('clicks',4.251,4.495,6.038,-3,1.46)
}else{
  cue('score',8.97,18.30,0,-2,1,.025,.265)
  cue('score',4.966,8.04,8.965,-.45,1,.036,.085)
  cue('clicks',.219,.535,0,-3.5,1.06)
  cue('servo',.11,1.11,.028,1.2,1.32,.015,.24,'highpass=f=155')
  cue('cup',.065,.59,1.319,1.3,.94)
  cue('clicks',3.437,3.601,2.286,-1,.95)
  cue('cup',.979,1.514,2.71,-1.8,1.19)
  cue('clicks',1.548,1.856,3.470,-.25,.94)
  cue('servo',.115,2.85,3.975,2.5,1.52,.025,.18)
  cue('clicks',4.257,4.526,4.44,-3,.75)
  cue('clicks',2.866,3.114,5.974,-2,1.05)
  cue('cup',.975,1.565,6.733,1.5,1.09)
  cue('servo',.14,1.14,7.277,-1,1.23,.087,.21)
  cue('clicks',5.865,6.126,7.97,-2,.97)
  cue('clicks',6.952,7.26,8.758,-2,.88)
  cue('servo',.08,2.63,8.855,1.8,1.83,.039,.20,'areverse')
  cue('clicks',8.004,8.24,9.232,-2,1.33)
  cue('cup',.059,.383,10.276,-3.9,1.28)
  cue('servo',.11,1.134,11.223,3.5,1.353,.04,.098)
}
const args=sources.flatMap(stem=>['-i',path+stem+'.wav'])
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
 'alimiter=limit='+(comparison ? .401 : .78)+':attack=3:release=48:level=0:latency=1[mix]')
const tmp=path+(comparison?'comparison.wav':'mix.wav')
ffmpeg([...args,'-filter_complex',lines.join(';'),'-map','[mix]','-c:a','pcm_f32le',tmp])
const target='loudnorm=I=-14:LRA=8:TP='+(comparison?'-2.9':'-1.6')
function level(input){
 const log=ffmpeg(['-i',input,'-vn','-af',target+':print_format=json','-f','null','-'],false)
 return JSON.parse(log.slice(log.lastIndexOf('{'),log.lastIndexOf('}')+1))
}
const p=level(tmp)
const normalize=target+':measured_I='+p.input_i+':measured_TP='+p.input_tp+':measured_LRA='+p.input_lra+
  ':measured_thresh='+p.input_thresh+':offset='+p.target_offset+':linear=true,aresample=48000,atrim=end_sample='+(length*48000)
const final=comparison?'out/learned-throw.mp4':'out/make-it-miss.mp4'
const picture=comparison?'.render/contrast/learned-throw.mp4':path+'picture.mp4'
ffmpeg(['-i',picture,'-i',tmp,'-map','0:v','-map','1:a','-c:v','copy','-c:a','aac',
 '-af',normalize,'-ar','48000','-ac','2','-b:a',comparison?'256k':'224k',...(comparison?['-cutoff','15600']:[]),'-map_metadata','-1','-t',String(length),'-movflags','+faststart',final])
if(!comparison)ffmpeg(['-i',path+'cover.png','-frames:v','1','-q:v','2','out/make-it-miss-cover.jpg'])
const loud=level(final)
console.log(final,'integrated',loud.input_i,'LUFS / true peak',loud.input_tp,'dBTP / range',loud.input_lra,'LU')
assert.ok(Math.abs(Number(loud.input_i)+14)<1&&Number(loud.input_tp)<-.6)
ffmpeg(['-xerror','-i',final,'-f','null','-'])
