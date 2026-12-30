// The performance is sixteen seconds, 480 frames. No synthetic speech.
// Supply the original stereo 48 kHz music and three foley stems locally.
// Reuse the first film's recorder sounds to keep the two clips coherent.
import {spawnSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../../../../',import.meta.url))
const delivery=resolve(root,'out/five')
const out=resolve(root,'.render/repair')
mkdirSync(delivery,{recursive:true})
const transfer=process.argv.includes('--transfer')
const name=transfer?'one-miss-320-pairs':'one-in-50000'
const movie=join(delivery,name+'.mp4')
const video=join(out,transfer?'transfer':'','picture.mp4')
const duration=16
const stems={bed:join(out,'bed.wav'),clicks:'.render/film/clicks.wav',cup:'.render/film/cup.wav',servo:'.render/film/servo.wav'}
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

// The original music punches in cold, drops down to glass and air at
// 4 seconds, rests on the code and snaps back on the color split.
cue('bed',0,16,0,-2.8,1,.002,.027,'equalizer=f=130:t=q:w=.81:g=-.6')
// The camera is close enough to hear the mechanism before the first miss.
servo(.018,.54,1.7,.98)
thunk(.436,-7.1,1.54,right)
tap(1.2,-2.1,.87)
tick(1.243,-7.3,1.08,left)
servo(1.36,.45,.6,1.39,'areverse')
// Each of the other five failed closes is a cut in a 400 ms grid.
for(const [i,rate] of [.89,.965,1.05,1.11,.72].entries()){
  const t=2.2+i*.4
  tap(t,i===4?-1.1:-2.95,rate,i%2?left:right)
  if(i===4)thunk(t+.015,-4.2,1.28)
}
// Drop the low end on the camera. One crisp click locates the seam.
tick(4.43,-9.5,1.35)
tap(5.60,-10.5,.82)
tick(6.10,-7.4,.67)
// The two actual code lines appear at frame 219 and 224. The loop
// leaves air at 8.3 s. A reversed motor cues the change of representation.
tick(7.298,-4.85,1.23,left)
tap(7.468,-6.45,1.32,right)
tick(7.985,-4.1,.92)
servo(8.68,.53,2.5,1.38,'areverse,highpass=f=300')
tick(9.50,-4.6,1.39,left)
// Two distinct grips, then two landings. Let the image settle on the chord.
servo(10.47,.55,-1.5,1.12,left)
tap(11.006,-1.9,.91,left)
servo(11.046,.58,.2,1.41,'areverse,'+left)
thunk(11.75,-2.7,1.31,left)
tick(11.79,-5.6,1.31,left)
servo(12.16,.43,-1.6,1.04,right)
tap(12.6,-1.7,1.05,right)
servo(12.68,.68,.5,1.21,'areverse,'+right)
thunk(13.55,-1.7,1.08,right)
tick(13.59,-5.8,1.24,right)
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
