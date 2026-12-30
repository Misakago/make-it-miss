// Run after the study edit, or pass --dev for a separate rehearsal mix.
import {spawnSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../../',import.meta.url))
const delivery=resolve(root,'out/five')
const out=resolve(root,'.render/first-take')
mkdirSync(delivery,{recursive:true})
const dev=process.argv.includes('--dev')
const name=dev?'first-take-preview':'first-take'
const movie=join(dev?out:delivery,name+'.mp4')
const video=join(out,dev?'dev':'','picture.mp4')
const duration=16
const stems={bed:'.render/five-mix/bed.wav',clicks:'.render/film/clicks.wav',cup:'.render/film/cup.wav',servo:'.render/film/servo.wav'}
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

// The bed and foley were made for this project with Sound. 30 fps.
// Set the first four clicks against the cube before the picture cuts wide.
const f=n=>n/30
cue('bed',0,16,0,-1.25,1,.002,.026,'equalizer=f=130:t=q:w=.81:g=-.55')
tap(f(2),-2.8,1.05,right)
servo(f(4),.74,.6,1.05,'highpass=f=340')
thunk(f(27),-2,1.29)
tick(f(27.5),-6,1.22)
servo(f(31),.39,-2.4,1.43,'areverse,'+left)
tap(f(50),-7.2,.82,left)
tick(f(57),-7.2,1.05,right)
// Two hollow impacts. The change in pitch follows the second marker.
servo(f(72),.375,-2.8,1.12,right)
thunk(f(84),-.7,1.26,left)
tap(f(84.4),-6.6,1.36,left)
servo(f(96),.742,-.45,1.28,'areverse,highpass=f=280')
thunk(f(126),-.45,1.47,right)
tick(f(127.2),-7.3,1.18,right)
// A turn, a soft plastic contact, then the deeper sound of the closing lid.
servo(f(145),.55,-.7,1.38)
servo(f(163),.328,-2.1,1.08,'areverse')
tap(f(174),-1.75,1.09,right)
tick(f(174.4),-6,1.45,right)
servo(f(184),.605,-1.66,1.16,left)
tap(f(203),-5.5,1.08)
thunk(f(210),.05,.95)
tick(f(210.4),-2.5,1.01)
// Four separate placements, then two distinct force onsets.
for(const [i,n] of [225,240,255,270].entries()){
  const fx=i%2?right:left
  servo(f(n-8),.226,-3.2,1+i*.096,fx)
  tap(f(n),-2.6,1+i*.09,fx)
  thunk(f(n+.3),-6.6,1.05+i*.09,fx)
}
tick(f(277),-7,1.45)
for(const [i,n] of [300,324].entries()){
  const fx=i?left:right
  servo(f(n-7),.21,-1,1.35+i*.25,'areverse,'+fx)
  thunk(f(n),.6,.81+i*.15,fx)
  tap(f(n+.36),-2.8,.76+i*.12,fx)
}
// The fingers close again and a displaced letter returns to the row.
servo(f(336),.34,-.68,1.36)
tick(f(348),-2,.86,left)
servo(f(349),.52,.2,1.21,'areverse')
thunk(f(375),-2.2,1.3,left)
tap(f(388),-2.5,1.07,right)
tick(f(398),-7,1.15)
tap(f(414),-5.9,1.15)
// Leave the last beat and shutter sound in the music clear.
const lines=[]
for(const [i,k] of Object.keys(stems).entries()){
  const refs=pieces.map((p,j)=>p.stem===k?'[s'+j+']':'').filter(Boolean)
  lines.push('['+i+':a]asplit='+refs.length+refs.join(''))
}
for(const [i,p] of pieces.entries())lines.push('[s'+i+']'+p.filter+'[q'+i+']')
const refs=pieces.map((_,i)=>'[q'+i+']').join('')
lines.push(refs+'amix=inputs='+pieces.length+':normalize=0:dropout_transition=0,'+
 'apad,atrim=0:'+duration+',afade=t=out:st=15.974:d=0.026,highpass=f=34,'+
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
assert(Math.abs(+measureOut.input_i+14)<1&&Number(measureOut.input_tp)<-1)
ffmpeg(['-xerror','-i',movie,'-f','null','-'])
