// The finished movies contain original generated music, narration and foley.
// WAVs, intermediate renders and generation files stay in the local build.
import {spawnSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {out,root,frames,fps} from './cuts.mjs'
const draft=process.argv.includes('--draft')
const musicOnly=process.argv.includes('--music')
const delivery=resolve(root,'out/five')
mkdirSync(delivery,{recursive:true})
const name='five-tasks'+(musicOnly?'-music':'')
const movie=join(draft?out:delivery,name+(draft?'-draft':'')+'.mp4')
const video=join(out,draft?'picture-draft.mp4':'picture.mp4')
const stems={bed:join(out,'bed.wav'),clicks:'.render/film/clicks.wav',cup:'.render/film/cup.wav',servo:'.render/film/servo.wav'}
if(!musicOnly)stems.voice=join(out,'vo/narrator.wav')
const duration=frames/fps
function ffmpeg(args,loud=false) {
  const p=spawnSync('ffmpeg',['-nostdin','-hide_banner','-nostats','-y',...(loud?[]:['-v','error']),...args],{
    windowsHide:true,encoding:'utf8',maxBuffer:5e6,cwd:root})
  if(p.status!==0)throw Error(p.stderr||'ffmpeg unavailable')
  return p.stderr
}

const pieces=[]
function cue(stem,from,to,start,level,rate=1,attack=.004,tail=.045,fx=''){
  const length=(to-from)/rate
  assert(start>=0&&start<duration&&Object.hasOwn(stems,stem))
  const chain=[
    'atrim=start='+from+':end='+to,'asetpts=PTS-STARTPTS',
    'asetrate='+Math.round(48000*rate),'aresample=48000','volume='+level+'dB',fx,
    'afade=t=in:st=0:d='+attack,'afade=t=out:st='+Math.max(0,length-tail)+':d='+tail,
    'adelay='+Math.round(48000*start)+'S:all=1']
  pieces.push({stem,filter:chain.filter(Boolean).join(',')})
}
const left='pan=stereo|c0=c0|c1=0.62*c1'
const right='pan=stereo|c0=0.62*c0|c1=c1'
function tap(at,level=-6,rate=1,fx=''){cue('clicks',1.54,1.807,at-.042/rate,level,rate,.002,.04,fx)}
function thunk(at,level=-4,rate=1,fx=''){cue('cup',.054,.624,at-.064/rate,level,rate,.008,.084,fx)}
function tick(at,level=-6,rate=1,fx=''){cue('clicks',5.843,6.12,at-.059/rate,level,rate,.002,.051,fx)}
const servo=(time,length,gain,pitch=1.45,fx='')=>cue('servo',.081,.081+pitch*length,time,gain,pitch,.028,.105,fx)

if(!musicOnly){
 cue('voice',0,duration,0,17.7,1,.005,.04,
  'highpass=f=88,equalizer=f=3250:t=q:w=1.2:g=1.05,acompressor=threshold=0.136:ratio=2.32:attack=7:release=81:makeup=1.44')
}
cue('bed',0,duration,0,musicOnly?-1.5:-7.6,1,.005,.03,musicOnly?'':"equalizer=f=2050:t=q:w=1:g=-1.25,volume='1+.44*clip((t-15.46)/.17,0,1)':eval=frame")
// J touches down, slides and comes to rest. Music already contains the typing.
servo(.016,.47,.4,1.53)
thunk(.229,-5,1.30)
tap(.826,-6,.86,left)
thunk(.887,-4.5,1.14)
tick(1.434,-11,1.2)
tap(2.414,-12,1.16)
tick(3.916,-10,.89)
// The first repair collects A on the right, then J on the left.
tick(4.19,-6.6,1.22,right)
servo(4.252,1.02,2.7,1.38,right)
thunk(5.616,-5,1.21,right)
tick(6.116,-7.5,1.1,left)
servo(6.175,.78,2.2,1.62,left)
thunk(7.012,-4.8,1.34,left)
tick(7.347,-10,.97)
// Counter-hold, ninety-degree turn and release.
servo(8.01,.68,-.3,1.57,right)
tick(8.757,-7,.92)
servo(8.827,.535,2.4,1.03,'areverse')
tap(9.37,-5.3,.91)
tick(9.426,-9,1.32)
// Clear the far marker, insert and open the jaws.
servo(10.149,.60,1.3,1.81,left)
thunk(11.004,-5,1.31)
tick(11.223,-7,1.13,right)
// Seat, swing the passive lid closed and cut to JEPA.
tick(12.467,-9,1.46,left)
servo(13.077,.59,-.35,1.36,right)
tap(13.852,-3.1,1.08)
thunk(13.877,-5.4,1.12)
thunk(14.31,-6.5,1.45,left)
const lines=[]
for(const [i,k] of Object.keys(stems).entries()){
  const refs=pieces.map((p,j)=>p.stem===k?'[s'+j+']':'').filter(Boolean)
  lines.push('['+i+':a]asplit='+refs.length+refs.join(''))
}
for(const [i,p] of pieces.entries())lines.push('[s'+i+']'+p.filter+'[q'+i+']')
const refs=pieces.map((_,i)=>'[q'+i+']').join('')
lines.push(refs+'amix=inputs='+pieces.length+':normalize=0:dropout_transition=0,'+
 'apad,atrim=0:'+duration+',afade=t=out:st=15.974:d=0.026,highpass=f=34,'+
 'alimiter=limit=0.76:attack=3:release=48:level=0:latency=1[mix]')
const master=join(out,name+'.wav')
ffmpeg([...Object.values(stems).flatMap(file=>['-i',file]),'-filter_complex',lines.join(';'),'-map','[mix]','-c:a','pcm_f32le',master])
const goal='loudnorm=I=-14:LRA=8:TP=-1.85'
function measure(input){
 const log=ffmpeg(['-i',input,'-vn','-af',goal+':print_format=json','-f','null','-'],true)
 return JSON.parse(log.slice(log.lastIndexOf('{'),log.lastIndexOf('}')+1))
}
const p=measure(master)
const normalize=goal+':measured_I='+p.input_i+':measured_TP='+p.input_tp+':measured_LRA='+p.input_lra+
  ':measured_thresh='+p.input_thresh+':offset='+p.target_offset+':linear=true,aresample=48000,atrim=end_sample='+(duration*48000)
ffmpeg(['-i',video,'-i',master,'-map','0:v','-map','1:a','-c:v','copy',
 '-c:a','aac','-af',normalize,'-ar','48000','-ac','2','-b:a','256k','-cutoff','17800',
 '-map_metadata','-1','-t',String(duration),'-movflags','+faststart',movie])
const measureOut=measure(movie)
console.log(name,measureOut.input_i,'LUFS',measureOut.input_tp,'dBTP',measureOut.input_lra,'LU')
assert(Math.abs(+measureOut.input_i+14)<1&&Number(measureOut.input_tp)<-.6)
ffmpeg(['-xerror','-i',movie,'-f','null','-'])
