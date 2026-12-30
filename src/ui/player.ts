import type { Frame,Policy } from '../contract'
import { comparedDrop, type Experiment, type Evaluation, type TestPair } from '../lab/experiment'
import type { Intervention } from '../lab/track'
import { addEvent, clamp, pathPoints } from '../lab/track'
import type { FromLab, ToLab } from '../lab/protocol'
import { createScene, type Stage } from '../scene'
import { dark, el, show, text, views, icon, type ViewName } from './ui'
import { t } from '../i18n'
import {sensors} from './timing'

interface Listeners {
  boot():void
  state():void
  feedback(message:string):void
  inputs():void
  done():void
  fault(error:string):void
}
interface Recording {evaluation:Evaluation; frames:Frame[]}
/** Follow each real throw. If a miss rolls behind the base, ease around the
 * shoulder so the red ball and the empty cup stay distinct on small screens. */
function followThrow(stage:Stage,frame:Frame,release:number){
  const cup=frame.bodies.white.p,ball=frame.bodies.red.p
  const elapsed=frame.t-release
  stage.lesson(elapsed,cup,ball)
  const behind=clamp((ball[1]-cup[1]-.06)/.2,0,1)
  const turn=clamp((elapsed-.4)/.4,0,1)*behind
  const ease=turn*turn*(3-2*turn)
  if(!ease)return
  stage.orbit(-112*ease,-16*ease)
  // Both badges sit on the same baseline. Keep the cup above them even
  // when a short viewport leaves little space below the camera center.
  const {top,height}=el('views').getBoundingClientRect()
  const center=top+height/2
  const room=el('before-label').getBoundingClientRect().top-center-10
  const reach=stage.project(cup)[1]-center
  if(reach>room&&room>0)stage.zoom(1-ease*(1-clamp(room/reach,.5,1)))
}

interface Pending {
  resolve:(recording:Recording)=>void
  report:(pair:TestPair)=>void
  reject:(error:Error)=>void
}

/** Wall time only advances the cursor. Every episode uses 10 ms ticks in a worker. */
export class Player {
  private worker=new Worker(new URL('../lab/physics.worker.ts',import.meta.url), {type:'module'})
  private id=0
  private live=true
  private init=true
  private outstanding=0
  private lastAt=0
  private due=0
  private pending:Intervention[]=[]
  private evaluation?:Pending
  private recording?:{resolve:(frames:Frame[])=>void; reject:(error:Error)=>void}
  get reference(){return this.before}
  private priorProgram?:Policy
  get referencePolicy(){return this.priorProgram}
  private delayed=false
  private waitReplay?:{prior:number;fitted:number}
  get fixedWait(){return this.delayed}
  private stage?:Stage
  private left?:Stage
  private before?:Frame[]
  private redraw=true
  private size=new ResizeObserver(()=>this.resize())
  private primaryView=el('primary-view')
  private stepSlider=el<HTMLElementTagNameMap['md-slider']>('scrub')
  private comparisonId=0
  private manual=false
  private autoRate=false
  private slowUntil=Infinity
  private preview?:{ from:number; rate:number; autoplay:boolean }
  private throwTime?:number
  private reduced=matchMedia('(prefers-reduced-motion: reduce)')
  private readonly events:Listeners
  frames:Frame[]=[]
  index=0
  playing=false
  ready=false
  speed=1
  view:ViewName='main'
  spec!:Experiment
  error=false
  get result(){return this.frames.at(-1)?.result}
  // In split view the shorter recording holds its real terminal pose while
  // the longer one runs to completion. Never append frames to either replay.
  private get lastIndex(){return Math.max(this.frames.length,this.before?.length??0)-1}
  get current(){return this.frames[Math.min(this.index,this.frames.length-1)]}
  get comparing(){return !!this.before}
  get finished(){return !!this.result && this.index===this.lastIndex}
  get hasStarted(){return this.frames.length>1 || this.playing}

  constructor(events:Listeners) {
    this.events=events
    this.worker.onmessage=(e:MessageEvent<FromLab>)=>this.receive(e.data)
    this.worker.onerror=()=>this.fail('Unable to start the physics worker.')
    this.stepSlider.oninput=()=>this.seek(this.stepSlider.value??0)
    this.size.observe(el('views'))
    this.wireOrbit(el('views'))
    document.addEventListener('visibilitychange',()=>{
      this.lastAt=performance.now()
      if (document.hidden && this.playing) this.pause()
    })
    createScene(el<HTMLCanvasElement>('stage'),dark()).then(s=>{
      this.stage=s
      s.setDark(dark())
      if (this.spec) s.setPath(pathPoints(this.spec.scenario),this.spec.scenario.twin)
      this.tryBoot()
      this.redraw=true
    }).catch(()=>this.fail('WebGL 2 could not start. Enable hardware acceleration and reload.'))
    requestAnimationFrame(this.tick)
  }

  private fail(message:string){
    this.error=true;this.playing=false
    this.evaluation?.reject(new Error(message));this.evaluation=undefined
    this.recording?.reject(new Error(message));this.recording=undefined
    this.events.fault(message)
  }
  private tryBoot(){
    if (!this.stage || !this.frames.length) return
    if (this.init) {
      this.init=false
      this.ready=true
      this.events.boot()
    }
  }
  private send(data:ToLab){this.worker.postMessage(data)}
  private receive(message:FromLab){
    if (message.id!==this.id) return
    switch (message.kind) {
      case 'error': this.fail(message.error); break
      case 'pair': this.evaluation?.report(message.pair);break
      case 'evaluated':this.evaluation?.resolve(message); this.evaluation=undefined;break
      case 'frames':{
        if(this.recording){
          this.recording.resolve(message.frames)
          this.recording=undefined
          return
        }
        const initial=!this.frames.length
        if (this.preview) {
          const {from,rate,autoplay}=this.preview
          this.preview=undefined
          this.frames=message.frames
          this.throwTime=this.frames.flatMap(f=>f.events).find(e=>e.type==='release')?.t
          this.index=clamp(from,0,this.frames.length-1)
          this.speed=rate
          this.playing=autoplay&&!document.hidden
          this.redraw=true
          this.setRateLabel()
          this.transport()
          this.tryBoot()
          this.events.state()
          return
        }
        const prior=this.index
        this.outstanding=0
        if (!message.frames.length) return
        this.frames.push(...message.frames)
        if (initial || this.playing) this.index=this.frames.length-1
        if(!initial && this.playing)this.changes(prior)
        this.redraw=true
        this.tryBoot()
        if (!this.result) return
        this.playing=false
        this.live=false
        this.index=this.frames.length-1
        this.transport()
        this.reveal()
        this.events.done()
        break
      }
    }
  }

  private tick=(now:number)=>{
    requestAnimationFrame(this.tick)
    const delta=Math.min(120,Math.max(0,now-this.lastAt))
    this.lastAt=now
    if (!this.stage||!this.frames.length) return
    if (this.playing) {
      this.due=Math.min(16,this.due+delta*.1*this.speed)
      const ticks=Math.floor(this.due)
      if (ticks && !this.outstanding) {
        this.due-=ticks
        if (this.index<this.lastIndex || !this.live) {
          const prior=this.index
          this.index=Math.min(this.lastIndex,this.index+ticks)
          this.changes(prior)
          if(this.autoRate && this.index>=this.slowUntil) {
            this.clearRate()
            if(!this.manual)this.camera('main',0)
          }
          if (!this.live && this.finished) {
            this.reveal()
            this.pause()
          }
          this.redraw=true
        } else {
          this.outstanding=ticks
          this.send({kind:'advance',id:this.id,ticks,changes:this.pending})
          this.pending=[]
        }
      }
    }
    if (this.redraw || this.stage.moving || this.left?.moving) this.render()
  }
  private changes(prior:number){
    if(document.body.classList.contains('learning'))return
    const input=this.spec.scenario.events.find(e=>e.tick>prior&&e.tick<=this.index)
    if(input){
      this.events.inputs()
      if(input.kind==='speed'&&!this.comparing)this.events.feedback('Speed changed')
    }
    if(this.comparing)return
    const cues:Record<string,string>={
      nudge:'Ball nudged',slip:'Lost the grip',retry:'Retrying the grasp',
      clear:'Route clear',pull:'Downward pull',blocked:'Path blocked',
    }
    const frames=this.frames.slice(prior+1,this.index+1)
    const events=frames.flatMap(f=>f.events)
    const cue=events.findLast(e=>cues[e.type])
    if(cue)this.events.feedback(cues[cue.type])
    else if(events.some(e=>e.type==='grasp'&&this.frames.slice(0,prior+1).some(f=>f.events.some(r=>r.type==='retry'&&r.step===e.step)))){
      this.events.feedback('Grasp recovered')
    }else if(events.some(e=>e.type==='caught'&&e.step===0)&&this.spec.policy.steps.length>1)this.events.feedback('First catch')
  }
  private render(){
    if (!this.stage || !this.current) return
    const frame=this.current
    if (this.redraw) {
      if(!el('program').hidden)sensors(frame)
      this.stage.setFrame(frame)
      if(this.throwTime!==undefined&&!this.manual&&!this.reduced.matches){
        this.stage.lesson(frame.t-this.throwTime,frame.bodies.white.p,frame.bodies.red.p)
      }
      if (this.left && this.before){
        const prior=this.before[Math.min(this.index,this.before.length-1)]
        this.left.setFrame(prior)
        if(this.waitReplay&&!this.manual&&!this.reduced.matches){
          followThrow(this.left,prior,this.waitReplay.prior)
          followThrow(this.stage,frame,this.waitReplay.fitted)
        }
        for(const [which,f] of [['before',prior],['after',frame]] as const){
          const label=el(which+'-label')
          const released=f.phase==='flight'||f.phase==='release'||f.phase==='settle'
          const result=f.result
          let message=this.priorProgram?t(which==='after'?'Fitted':this.fixedWait?'Fixed +140 ms':'Unfitted'):t(which==='after'?'After':'Before')
          if(result){
            message+=' · '+t(result.success?'Caught':'Missed')
          } else if(released) message+=' · '+t('Released')
          text(label.id,message)
          label.classList.toggle('pass',result?.success===true)
          label.classList.toggle('fail',result?.success===false)
        }
      }
      const clock=(this.before?.[this.index]?.t??frame.t).toFixed(2)+' s'
      text('elapsed',clock)
      const max=this.result?this.lastIndex:Math.max(this.lastIndex,this.spec.policy.steps.length*420)
      this.stepSlider.max=max
      this.stepSlider.value=this.index
      this.stepSlider.valueLabel=clock
      this.stepSlider.disabled=!this.result
      const labels:Record<string,string>={approach:'Approaching',grasp:'Gripping',lift:'Lifting',carry:'Moving',avoid:'Avoiding wall',hover:'Aiming',swing:'Swinging',release:'Releasing',flight:'In flight',settle:'Checking catch',success:'Caught',failure:frame.result?.reason||'Missed'}
      text('status',t(this.finished?labels[frame.phase]:this.playing?labels[frame.phase]||'Running':this.index===0?'':'Paused'))
    }
    this.stage.render()
    this.left?.render()
    this.redraw=false
  }
  private resize(){
    this.stage?.resize();this.left?.resize();this.redraw=true
  }

  private wireOrbit(container:HTMLElement) {
    container.onkeydown=e=>{
      const move:Record<string,[number,number]>={ArrowLeft:[-38,0],ArrowRight:[38,0],ArrowUp:[0,24],ArrowDown:[0,-24]}
      if(move[e.key]) {
        e.preventDefault()
        this.each(s=>s.orbit(...move[e.key]))
        this.manual=true
        text('camera-label',t('Custom'))
      }else if(e.key==='+'||e.key==='=')this.zoom(1.14)
      else if(e.key==='-')this.zoom(1/1.14)
      else if(e.key==='Home'){e.preventDefault();this.camera('main')}
    }
    const pts=new Map<number,[number,number]>()
    const dist=()=>{
      const [a,b]=[...pts.values()]
      return a && b ? Math.hypot(a[0]-b[0],a[1]-b[1]):0
    }
    container.onpointerdown=e=>{
      if (e.button!==0) return
      container.setPointerCapture(e.pointerId)
      pts.set(e.pointerId,[e.clientX,e.clientY])
    }
    container.onpointermove=e=>{
      const old=pts.get(e.pointerId)
      if (!old) return
      const before=dist()
      pts.set(e.pointerId,[e.clientX,e.clientY])
      if (pts.size===1) {
        this.each(s=>s.orbit(e.clientX-old[0],e.clientY-old[1]))
        this.manual=true
        text('camera-label',t('Custom'))
      } else if(before) this.zoom(clamp(dist()/before,.8,1.25))
    }
    container.onpointerup=container.onpointercancel=container.onlostpointercapture=(e)=>{pts.delete(e.pointerId)}
    container.addEventListener('wheel',e=>{
      if(e.ctrlKey||matchMedia('(pointer:coarse)').matches) return
      e.preventDefault()
      this.zoom(Math.exp(-clamp(e.deltaY,-120,120)*.0017))
    },{passive:false})
  }
  private each(fn:(stage:Stage)=>void) {
    if(this.stage) fn(this.stage)
    if(this.left) fn(this.left)
    this.redraw=true
  }
  zoom(scale:number){this.manual=true;this.each(s=>s.zoom(scale))}
  theme(isDark:boolean){this.each(s=>s.setDark(isDark))}
  camera(view:ViewName,ms=430){
    this.waitReplay=undefined
    this.manual=view!=='main'
    this.view=view
    text('camera-label',t(views[view]))
    const duration=this.reduced.matches?0:ms
    const frameCamera=(stage:Stage|undefined,f?:Frame)=>{
      const step=this.spec?.policy.steps[f?.step??0]
      const cup=f?.bodies[step?.cup??'blue']?.p
      const thrown=step?.motion==='toss'&&f?.result?f.bodies.red?.p:undefined
      stage?.setCamera(view,duration,cup,thrown)
    }
    frameCamera(this.stage,this.current)
    if(this.before)frameCamera(this.left,this.before[Math.min(this.index,this.before.length-1)])
    this.redraw=true
  }
  private reveal(){
    this.clearRate()
    if (!this.result?.success||this.manual||this.waitReplay)return
    if(this.comparing){this.camera('rim',740);this.manual=false}
    else if(this.spec.scenario.twin && this.throwTime===undefined){
      const solo=this.spec.policy.steps.length===1&&this.spec.policy.steps[0].motion==='toss'
      this.camera(solo?'rim':'top',630)
      this.manual=false
    }
  }
  private clearRate(){
    if(!this.autoRate) return
    this.autoRate=false
    this.speed=1
    this.setRateLabel()
  }
  /** Show the verified drop at quarter speed. The full synchronized run remains on the timeline. */
  drop(autoplay=true){
    if(!this.result)return
    const pair=comparedDrop(this.before,this.frames)
    this.index=pair.start
    this.camera(this.spec.policy.steps[pair.step]?.motion?'main':'close',0)
    if(this.fixedWait&&pair.step===1&&pair.prior.at!=null&&pair.next.at!=null&&!this.reduced.matches){
      this.waitReplay={prior:pair.prior.at,fitted:pair.next.at}
    }
    this.manual=false
    this.autoRate=true
    // Return to normal speed for later transfers or an unproductive wait.
    this.slowUntil=Math.max(pair.prior.index,pair.next.index)+110
    this.speed=.25
    this.setRateLabel()
    if(autoplay)this.play()
    else this.pause()
  }
  async compare(frames:Frame[],program?:Policy,fixedWait=false){
    this.single()
    const id=++this.comparisonId
    const before=document.createElement('div')
    before.className='view';before.id='reference-view'
    before.innerHTML='<canvas></canvas><span id="before-label" class="compare-label"></span>'
    before.querySelector('canvas')!.setAttribute('aria-labelledby','before-label')
    before.querySelector('span')!.textContent=t(fixedWait?'Fixed +140 ms':program?'Unfitted':'Before')
    text('after-label',t(program?'Fitted':'After'))
    el('stage').setAttribute('aria-describedby','after-label')
    this.primaryView.before(before)
    show('after-label')
    el('arena').classList.add('split')
    const left=await createScene(before.querySelector('canvas')!,dark())
    if (id!==this.comparisonId) { left.dispose();return }
    this.before=frames;this.left=left;this.priorProgram=program
    this.delayed=fixedWait
    el('arena').classList.toggle('fixed-wait',fixedWait)
    left.setDark(dark())
    this.resize()
    left.setPath(pathPoints(this.spec.scenario),this.spec.scenario.twin)
    this.camera('close',0)
  }
  single(){
    this.comparisonId++
    const active=!!this.left
    this.left?.dispose()
    this.clearRate()
    this.before=this.left=this.priorProgram=undefined
    this.delayed=false
    this.index=Math.min(this.index,Math.max(0,this.lastIndex))
    el('reference-view')?.remove();show('after-label',false)
    el('stage').removeAttribute('aria-describedby')
    el('after-label').classList.remove('pass','fail')
    el('arena').classList.remove('split','fixed-wait')
    if(active)this.resize()
    if(active||(!this.manual && this.view!=='main'))this.camera('main',0)
  }
  load(spec: Experiment,autoplay=false,keepCompare=false){
    this.preview=undefined
    this.throwTime=undefined
    if (!keepCompare) this.single()
    this.live=true;this.spec=spec
    this.id++;this.frames=[];this.index=0
    this.pending=[];this.outstanding=this.due=0
    this.playing=autoplay
    this.stage?.setPath(pathPoints(spec.scenario),spec.scenario.twin)
    this.send({id:this.id,kind:'load',spec})
    this.transport()
  }

  /** Compute a fresh on-device trial, then let the visitor scrub any moment of it. */
  example(spec:Experiment,from:number,rate:number,autoplay=true){
    this.single()
    this.preview={from,rate,autoplay}
    this.live=false;this.spec=spec;this.id++
    this.pending=[];this.outstanding=this.due=0
    this.frames=[];this.index=0;this.playing=false
    this.stage?.setPath(pathPoints(spec.scenario),spec.scenario.twin)
    this.send({id:this.id,kind:'record',spec})
    this.transport()
  }

  playArchive(spec:Experiment,frames:Frame[],autoplay=true,keepComparison=false) {
    this.preview=undefined
    this.throwTime=undefined
    if(!keepComparison)this.single()
    this.live=false;this.spec=spec;this.id++
    this.pending=[];this.outstanding=this.due=0
    this.frames=frames;this.index=0
    this.stage?.setPath(pathPoints(spec.scenario),spec.scenario.twin)
    this.playing=autoplay
    this.transport()
  }
  /** A fresh episode without eligibility tests. Neither program is being edited. */
  record(spec:Experiment):Promise<Frame[]> {
    this.pause()
    this.live=false
    const id=++this.id
    return new Promise((resolve,reject)=>{
      this.recording={resolve,reject}
      this.send({kind:'record',id,spec})
    })
  }
  validate(spec:Experiment,candidate:Policy,report:(pair:TestPair)=>void) {
    this.pause()
    this.live=false
    this.id++
    return new Promise<Recording>((resolve,reject)=>{
      this.evaluation={resolve,report,reject}
      this.send({kind:'validate',id:this.id,spec,candidate})
    })
  }
  change(input:Intervention) {
    if (!this.live || this.spec.scenario.events.length>=158) return false
    input.tick=this.frames.length+this.outstanding
    if(input.tick<1) input.tick=1
    addEvent(this.spec.scenario,input)
    this.pending.push(input)
    return true
  }
  private transport(){
    this.redraw=true
    el('transport').innerHTML=icon(this.playing?'Pause':this.finished?'RefreshCw':'Play')
  }
  relabel(){
    this.redraw=true
    text('camera-label',t(views[this.view]))
  }
  pause(){this.playing=false;this.transport();this.events.state()}
  play(){
    if (!this.ready||this.evaluation||this.recording) return
    if(this.finished) {
      this.index=0
      if(this.comparing){this.camera(this.spec.policy.steps.some(s=>s.motion)?'main':'close',0);this.manual=false}
      else if((this.view==='top'||this.view==='rim')&&!this.manual)this.camera('main',0)
    }
    this.playing=true
    this.transport();this.events.state()
  }
  seek(index:number){
    this.playing=false
    if(this.comparing&&this.view==='rim'&&index<this.lastIndex){this.camera(this.spec.policy.steps.some(s=>s.motion)?'main':'close',0);this.manual=false}
    if((this.view==='top'||this.view==='rim')&&!this.manual&&index<this.frames.length-1)this.camera('main',0)
    this.index=clamp(index,0,Math.max(0,this.lastIndex))
    this.transport();this.events.state()
  }
  rate(){
    this.autoRate=false
    this.speed=this.speed===1?.5:this.speed===.5?.25:this.speed===.25?2:1
    this.setRateLabel()
  }
  private setRateLabel(){
    text('rate',this.speed+'×')
    el('rate').setAttribute('aria-label',t('Playback speed')+' '+this.speed+'×')
  }
}
