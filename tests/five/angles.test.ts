import test from 'node:test'
import assert from 'node:assert/strict'
import {angles,aimCode,point,degrees} from '../../src/five/aim/angles'

test('all 14,641 legal pairs have distinct, round-trippable codes',()=>{
  const codes=new Set<string>()
  for(let a=-60;a<=60;a++)for(let b=-60;b<=60;b++){
    const encoded=aimCode([a,b])
    assert.deepEqual(angles(encoded),[a,b])
    codes.add(encoded)
  }
  assert.equal(codes.size,121*121)
})
test('a copied challenge only admits canonical bounded integer pairs',()=>{
  for(const value of ['wide','shell','aim:0','aim:60.0,3','aim:+2,5','aim:01,11','aim:0,-0',
    'aim:5,-061','aim:61,4','aim:30,-61','aim:1,-1,4','aim:6e1,2','aim:,1','aim: 1,2','aim:0,0\n',
    'aim:１,2','aim:0,0.0','aim:0,NaN',null,0,{},[0,1],undefined]){
    assert.equal(angles(value),undefined)
  }
  for(const v of [Infinity,-61,61,1.1,NaN])assert.throws(()=>aimCode([0,v]))
})
test('dial is centered on the near edge and points right for positive angles',()=>{
  assert.equal(point(0,100),0)
  assert.equal(point(25,25),45)
  assert.equal(point(-32,32),-45)
  assert.equal(point(10,-1),60)
  assert.equal(point(-10,0),-60)
  assert.equal(degrees(-60),'−60°')
  assert.equal(degrees(0),'0°')
  assert.equal(degrees(60),'+60°')
})
