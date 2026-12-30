// Twelve seconds. Original Sound music and foley stay local.
// Use --scores for the independently validated new-layout ending.
import {spawnSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../../../../',import.meta.url))
const delivery=resolve(root,'out/five')
const out=resolve(root,'.render/frontier-film')
mkdirSync(delivery,{recursive:true})
const scored=process.argv.includes('--scores')
const name=scored?'123-pixels':'123-pixels-replay'
const movie=join(delivery,name+'.mp4')
const video=join(out,scored?'scores':'','picture.mp4')
const duration=12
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

// The opening image has no robot motion. The two pan positions are
// the two dots measured on frame 0. Silence at the rejected command.
cue('bed',0,12,0,-.7,1,.001,.024,'equalizer=f=115:t=q:w=.85:g=-.9')
tap(.086,-7.9,1.21,left)
tick(.792,-3.7,1.24,right)
thunk(.814,-8.1,1.33)
servo(1.295,.325,-2.85,1.67,'areverse,highpass=f=420')
tap(1.602,-6.7,.87)
tick(2,-1.8,.86,left)
tick(2.4,-2.8,1.03,right)
servo(2.807,.374,.18,.99,'areverse,highpass=f=290')
tap(3.2,-5.2,.71)
// The code changes the measurement. Locate three parts of the outline.
tick(4.005,-7.9,1.49,left)
tap(4.402,-8.8,1.26)
tick(4.8,-5.3,1.14,right)
// Align the effects with measured contact in the source trajectory.
// The first well is on the left and the second on the right in frame.
for(const [i,fx] of [left,right].entries()){
  const tr=i*1.6
  servo(5.6+tr,.407,1.1,1.13+i*.1,fx)
  tap(6+tr,-1.25,.97+i*.12,fx)
  servo(6.03+tr,.58,.38,1.56-i*.18,'areverse,'+fx)
  servo(6.587+tr,.39+i*.19,-1.6,1.21-i*.05,fx)
  const land=i===0?7:8.8
  thunk(land,-2.6,1.49+i*.05,fx)
  tick(land+.012,-3.8,1.21+i*.11,fx)
}
// A short intake, a stop at the lid and the tail of the original chord.
servo(9.19,.505,.68,1.16,'areverse')
tap(9.8,-4.3,1.28)
thunk(10,-.25,1.03)
tap(10.016,-3.4,1.18)
tick(10.403,-7.4,.84)
const lines=[]
for(const [i,k] of Object.keys(stems).entries()){
  const refs=pieces.map((p,j)=>p.stem===k?'[s'+j+']':'').filter(Boolean)
  lines.push('['+i+':a]asplit='+refs.length+refs.join(''))
}
for(const [i,p] of pieces.entries())lines.push('[s'+i+']'+p.filter+'[q'+i+']')
const refs=pieces.map((_,i)=>'[q'+i+']').join('')
lines.push(refs+'amix=inputs='+pieces.length+':normalize=0:dropout_transition=0,'+
 'apad,atrim=0:'+duration+',afade=t=out:st=11.974:d=0.026,highpass=f=34,'+
 'alimiter=limit=0.267:attack=4:release=55:level=0:latency=1[mix]')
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
