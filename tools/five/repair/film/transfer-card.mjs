// Optional alternate ending. Only completed non-pilot paired archives qualify.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'

export function transferCard(root,evidence,python){
  // The archived checker reconstructs the public draw and reads every pair.
  // It also checks both source files and the changed angle distribution.
  const env={...process.env,OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}
  const raw=readFileSync(join(evidence,'summary.json'))
  const p=JSON.parse(execFileSync(python,['-B',join(root,'tools/five/repair/transfer.py'),
    'verify','--out',evidence],{env,windowsHide:true}))
  assert.deepEqual(p,JSON.parse(raw))
  assert.equal(p.schema,'five-contact-transfer-v1')
  assert.equal(p.pilot,false);assert.equal(p.primary,false)
  assert.equal(p.pairs,320)
  assert.equal(p.matched_openings,p.pairs)
  assert.equal(p.matched_plans,p.pairs)
  assert.equal(p.both+p.neither+p.improved+p.regressed,p.pairs)
  assert.equal(p.both+p.regressed,p.old.success)
  assert.equal(p.both+p.improved,p.new.success)
  assert.equal(p.new.success-p.old.success,p.net)
  return {pairs:p.pairs,old:p.old.success,revised:p.new.success,gains:p.improved,losses:p.regressed,
    both:p.both,neither:p.neither,summary_sha256:createHash('sha256').update(raw).digest('hex'),
    receipt_sha256:p.receipt_sha256,rows_sha256:p.rows_sha256}
}

export function transferCaptions(root,out,d){
  const tail={
    en:['[Motor whirs] Same start. E first.','Replay passed. Score unchanged.',
      d.pairs+' new starts. '+d.gains+' gains, '+d.losses+' losses.'],
    'zh-CN':['[电机声] 相同开局，先夹回 E。','重跑通过，原测成绩不变。',
      '另测 '+d.pairs+' 局，'+d.gains+' 局改善，'+d.losses+' 局退步。'],
    'zh-TW':['[馬達聲] 相同開局，先夾回 E。','重跑通過，原測成績不變。',
      '另測 '+d.pairs+' 局，'+d.gains+' 局改善，'+d.losses+' 局退步。'],
    ja:['[モーター音] 同じ配置でまずE。','再試行は成功。元の成績は変更なし。',
      '別の'+d.pairs+'配置で'+d.gains+'件改善、'+d.losses+'件悪化。'],
    ko:['[모터음] 같은 배치에서 E부터.','재시도 성공. 기존 점수는 그대로.',
      '새 배치 '+d.pairs+'개, '+d.gains+'개 개선·'+d.losses+'개 악화.'],
  }
  const dest=join(out,'captions')
  mkdirSync(dest,{recursive:true})
  for(const [lang,lines] of Object.entries(tail)){
    const vtt=readFileSync(join(root,'public/five/repair/captions',lang+'.vtt'),'utf8')
    const blocks=vtt.trim().replaceAll('\r','').split('\n\n')
    assert.equal(blocks[0],'WEBVTT')
    assert.equal(blocks.length,10)
    for(const [i,line] of lines.entries()){
      const [id,time]=blocks[i+7].split('\n')
      assert.equal(+id,i+7)
      assert(time.startsWith(['00:00:10.400','00:00:12.000','00:00:14.000'][i]))
      assert(Array.from(line).reduce((n,c)=>n+(c.codePointAt(0)>127?2:1),0)<=36)
      blocks[i+7]=[id,time,line].join('\n')
    }
    writeFileSync(join(dest,lang+'.vtt'),blocks.join('\n\n')+'\n')
  }
}
