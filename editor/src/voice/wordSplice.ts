export type Segment = { start: number; end: number }

export function spliceSamples(base: Float32Array, donor: Float32Array, at: Segment, from: Segment, rate: number) {
  function bounds(range: Segment, size: number) {
    const start = Math.round(range.start * rate)
    const end = Math.round(range.end * rate)
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > size || start >= end) throw Error('Invalid selection')
    return [start, end]
  }
  const [a,b] = bounds(at, base.length)
  const [c,d] = bounds(from, donor.length)
  const size = d-c
  const result = new Float32Array(base.length - (b-a) + size)
  result.set(base.subarray(0,a))
  result.set(donor.subarray(c,d),a)
  result.set(base.subarray(b),a+size)
  const fade = Math.min(Math.round(rate*.005), Math.floor(size/2), Math.floor((b-a)/2))
  for (let i=0; i<fade; i++) {
    const blend = (i+1)/(fade+1)
    if (a>0) result[a+i] = base[a+i]*(1-blend) + donor[c+i]*blend
    if (b<base.length) result[a+size-1-i] = base[b-1-i]*(1-blend) + donor[d-1-i]*blend
  }
  return result
}

export function toWav(channels: Float32Array[], rate: number) {
  const frames = channels[0].length
  const stride = channels.length*2
  const bytes = new ArrayBuffer(44+frames*stride)
  const view = new DataView(bytes)
  const tag = (offset: number, value: string) => [...value].forEach((ch,i)=>view.setUint8(offset+i,ch.charCodeAt(0)))
  tag(0,'RIFF'); view.setUint32(4,bytes.byteLength-8,true); tag(8,'WAVE'); tag(12,'fmt ')
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,channels.length,true)
  view.setUint32(24,rate,true); view.setUint32(28,rate*stride,true); view.setUint16(32,stride,true)
  view.setUint16(34,16,true); tag(36,'data'); view.setUint32(40,bytes.byteLength-44,true)
  for (let i=0; i<frames; i++) for (let ch=0; ch<channels.length; ch++) {
    const v = Math.max(-1,Math.min(1,channels[ch][i]))
    view.setInt16(44+i*stride+ch*2,Math.round(v*(v<0?32768:32767)),true)
  }
  return new Blob([bytes],{type:'audio/wav'})
}
