import { expect, it } from 'vitest'
import { spliceSamples, toWav } from './wordSplice'
it('replaces independent selections and keeps the first recording outside the cut',()=>{
  const base=Float32Array.from([.1,.2,.3,.4,.5,.6])
  const newTake=Float32Array.from([1,0,-1,.7,.8])
  const mix=spliceSamples(base,newTake,{start:.2,end:.4},{start:0,end:.3},10)
  expect([...mix]).toEqual([...base.slice(0,2),1,0,-1,...base.slice(4)])
  expect(()=>spliceSamples(base,newTake,{start:1,end:0},{start:0,end:.2},10)).toThrow()
})
it('exports a PCM WAV with the actual channel count and duration',async()=>{
  const b=toWav([new Float32Array(12),new Float32Array(12)],44100)
  const view=new DataView(await b.arrayBuffer())
  expect(view.getUint16(22,true)).toBe(2)
  expect(view.getUint32(24,true)).toBe(44100)
  expect(view.getUint32(40,true)).toBe(48)
})
