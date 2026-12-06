import { useEffect, useRef, useState } from 'react'
import { audioUrls } from './voiceData'
import { writeFinal } from './finalRecording'
import { spliceSamples, toWav, type Segment } from './wordSplice'
import type { VoiceItem, VoiceTake } from './voiceReview'

const copy = {
  en: { title:'Edit recordings · Replace a word', base:'Keep the rest from', original:'Original game recording', donor:'Take the replacement from', pick:'Drag across the word on each waveform. Listen to each selection and adjust its edges in seconds.', start:'Start', end:'End', part:'Play selection', preview:'Preview result', save:'Save as final', replace:'Replace saved final', saved:'Saved final', download:'Download WAV', one:'Saving updates this line’s player in Voice Review. Download WAV to export the final for Unity.', loading:'Loading recordings…', failed:'Could not complete the operation.', mode:'What to keep', splice:'Replace a selected passage', whole:'Entire new take', unchanged:'Entire base recording', take:'Take', noTake:'Generate a new take to replace a word.', close:'Close editor' },
  he: { title:'עריכת ההקלטות · החלפת מילה', base:'מקור לשאר המשפט', original:'ההקלטה המקורית במשחק', donor:'מקור לקטע החלופי', pick:'גררו על פני המילה בכל אחד מגלי הקול. האזינו לקטע ודייקו את ההתחלה והסיום בשניות.', start:'התחלה', end:'סיום', part:'ניגון הבחירה', preview:'האזנה לתוצאה', save:'שמירה כגרסה סופית', replace:'החלפת הגרסה הסופית', saved:'הגרסה הסופית השמורה', download:'הורדת WAV', one:'השמירה מעדכנת את הנגן של המשפט בבדיקת ההקלטות. אפשר להוריד WAV לייבוא ל־Unity.', loading:'טוען הקלטות…', failed:'לא ניתן להשלים את הפעולה.', mode:'מה לשמור', splice:'החלפת קטע נבחר', whole:'כל הטייק החדש', unchanged:'הקלטת הבסיס במלואה', take:'טייק', noTake:'כדי להחליף מילה יש ליצור קודם טייק חדש.', close:'סגירת העורך' },
}
type Lang = keyof typeof copy
type Labels = typeof copy.en

function WaveSelection({ title, buffer, range, change, listen, t }: {
  title:string; buffer:AudioBuffer; range:Segment; change:(s:Segment)=>void; listen:()=>void; t:Labels
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const anchor = useRef<number|null>(null)
  useEffect(()=>{
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const w = ctx.canvas.width, h = ctx.canvas.height, data = buffer.getChannelData(0)
    ctx.clearRect(0,0,w,h)
    ctx.strokeStyle='#25685e'; ctx.beginPath()
    for(let x=0; x<w; x++) {
      let low=0, high=0
      const end = Math.min(data.length, Math.ceil((x+1)*data.length/w))
      for(let i=Math.floor(x*data.length/w); i<end; i++) {low=Math.min(low,data[i]); high=Math.max(high,data[i])}
      ctx.moveTo(x,h*(.5-high*.48)); ctx.lineTo(x,h*(.5-low*.48)+1)
    }
    ctx.stroke()
  },[buffer])
  const duration=buffer.duration
  function time(e: React.PointerEvent<HTMLDivElement>) {
    const rect=e.currentTarget.getBoundingClientRect()
    return Math.max(0,Math.min(duration,(e.clientX-rect.left)*duration/rect.width))
  }
  const min = Math.min(.01,duration)
  function drag(e: React.PointerEvent<HTMLDivElement>) {
    if(anchor.current===null)return
    const p=time(e), a=Math.min(anchor.current,p,duration-min)
    change({start:a,end:Math.max(a+min,anchor.current,p)})
  }
  return <fieldset className="vr-word-range"><legend>{title}</legend>
    <div className="vr-word-wave" dir="ltr" title={title} onPointerDown={e=>{
      e.currentTarget.setPointerCapture(e.pointerId); anchor.current=time(e); drag(e)
    }} onPointerMove={drag} onPointerUp={e=>{drag(e);anchor.current=null}} onPointerCancel={()=>{anchor.current=null}}>
      <canvas ref={canvas} width="900" height="68" aria-hidden="true"/>
      <span style={{left:range.start/duration*100+'%',width:(range.end-range.start)/duration*100+'%'}}/>
    </div>
    <div className="vr-word-times">{(['start','end'] as const).map(k=><label key={k}>{t[k]} (s)
      <input type="number" dir="ltr" step=".01" min="0" max={duration} value={Number(range[k].toFixed(3))}
        onChange={e=>{
          const n=e.currentTarget.valueAsNumber
          if(!Number.isFinite(n))return
          change(k==='start'?{...range,start:Math.max(0,Math.min(n,range.end-min))}:{...range,end:Math.min(duration,Math.max(n,range.start+min))})
        }}/></label>)}
      <button className="vr-button" onClick={listen}>▶ {t.part}</button>
    </div></fieldset>
}

export function useBlobUrl(blob: Blob | null) {
  const [url,setUrl]=useState('')
  useEffect(()=>{
    if(!blob){setUrl('');return}
    const next=URL.createObjectURL(blob);setUrl(next)
    return ()=>URL.revokeObjectURL(next)
  },[blob])
  return url
}

type EditorProps = {
  item: VoiceItem
  takes: VoiceTake[]
  final: Blob | null
  canSave: boolean
  onSaved: (blob: Blob) => void
}

export function WordSpliceEditor(props: EditorProps) {
  const [open,setOpen]=useState(false)
  const [lang,setLang]=useState<Lang>(()=>localStorage.getItem('voiceReview.checkLanguage')==='en'?'en':'he')
  const t=copy[lang]
  return <section className="vr-word" dir={lang==='he'?'rtl':'ltr'}>
    <button className="vr-button" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?t.close:t.title}</button>
    {open && <><select aria-label="Language / שפה" value={lang} onChange={e=>setLang(e.target.value as Lang)}><option value="he">עברית</option><option value="en">English</option></select>
      <SplicePanel {...props} t={t}/></>}
  </section>
}

function SplicePanel({item,takes,t,final,canSave,onSaved}: EditorProps & {t:Labels}) {
  const [donorId,setDonorId]=useState('')
  const donor=takes.find(x=>x.id===donorId) ?? takes[0]
  const donorPath=donor?.audio_path
  const [baseId,setBaseId]=useState(takes[1]?.id ?? 'original')
  const baseTake=takes.find(x=>x.id===baseId)
  const useSaved=baseId==='final' && !!final
  const basePath=baseTake?.audio_path ?? item.audio_path
  const baseLabel=useSaved?t.saved:baseTake?t.take+' '+(takes.length-takes.indexOf(baseTake)):t.original
  const donorLabel=donor?t.take+' '+(takes.length-takes.indexOf(donor)):t.donor
  const [mode,setMode]=useState('splice')
  const effectiveMode=donorPath?mode:'unchanged'
  const [buffers,setBuffers]=useState<AudioBuffer[]>([])
  const [a,setA]=useState<Segment>({start:0,end:0})
  const [b,setB]=useState<Segment>({start:0,end:0})
  const [preview,setPreview]=useState<Blob|null>(null)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const playing=useRef<AudioBufferSourceNode|null>(null)
  const context=useRef<AudioContext|null>(null)
  const finalUrl=useBlobUrl(final), previewUrl=useBlobUrl(preview)
  const file=(item.clip_path.split('/').pop() || 'voice').replace(/\.[^.]*$/,'')+'.wav'

  function stop() { if(playing.current){playing.current.stop();playing.current=null} }
  function invalidate(){stop();setPreview(null);setError('')}
  useEffect(()=>{
    let alive=true
    const ac=new AudioContext({sampleRate:44100});context.current=ac
    const paths=[...(useSaved?[]:[basePath]), ...(donorPath && effectiveMode!=='unchanged'?[donorPath]:[])]
    setBuffers([]);setPreview(null);setError('')
    async function load() {
      const links=await audioUrls(paths)
      const result=await Promise.all(paths.map(async path=>{
        const url=links.get(path);if(!url)throw Error('Recording unavailable.')
        const res=await fetch(url);if(!res.ok)throw Error('Recording unavailable.')
        return ac.decodeAudioData(await res.arrayBuffer())
      }))
      if(useSaved && final) result.unshift(await ac.decodeAudioData(await final.arrayBuffer()))
      if(!alive)return
      setBuffers(result)
      setA({start:0,end:Math.min(.9,result[0].duration)})
      if(result[1])setB({start:0,end:Math.min(.9,result[1].duration)})
    }
    load().catch(e=>{if(alive)setError(String(e.message ?? e))})
    return ()=>{alive=false;stop();context.current=null;void ac.close()}
  },[basePath, useSaved, useSaved ? final : null, donorPath, effectiveMode])
  async function audition(buffer:AudioBuffer,range?:Segment) {
    const ac=context.current
    if(!ac)return
    stop()
    document.querySelectorAll('audio').forEach(el=>el.pause())
    await ac.resume()
    if(context.current!==ac)return
    stop()
    const src=ac.createBufferSource();src.buffer=buffer;src.connect(ac.destination);playing.current=src
    src.onended=()=>{if(playing.current===src)playing.current=null}
    src.start(0,range?.start ?? 0,range?range.end-range.start:buffer.duration)
  }
  function makePreview() {
    try {
      const [base,newTake]=buffers
      const source=effectiveMode==='whole'?newTake:base
      const ac=context.current
      if(!source||!ac)return
      const channels=Array.from({length:source.numberOfChannels},(_,i)=>effectiveMode==='splice'
        ?spliceSamples(base.getChannelData(i),newTake.getChannelData(Math.min(i,newTake.numberOfChannels-1)),a,b,base.sampleRate):source.getChannelData(i))
      const result=ac.createBuffer(channels.length,channels[0].length,source.sampleRate)
      channels.forEach((ch,i)=>result.getChannelData(i).set(ch))
      setPreview(toWav(channels,source.sampleRate));void audition(result).catch(e=>setError(e.message))
    }catch(e){setError(e instanceof Error?e.message:t.failed)}
  }
  async function save() {
    if(!preview||saving)return
    setSaving(true);setError('')
    try {await writeFinal(item,preview);onSaved(preview)}
    catch(e){setError(e instanceof Error?e.message:t.failed)}
    finally{setSaving(false)}
  }
  return <div className="vr-word-panel">
    <p>{t.one}</p>
    <label>{t.mode} <select value={effectiveMode} disabled={saving} onChange={e=>{invalidate();setMode(e.target.value)}}>
      {donor&&<option value="splice">{t.splice}</option>}{donor&&<option value="whole">{t.whole}</option>}<option value="unchanged">{t.unchanged}</option></select></label>
    {effectiveMode!=='whole'&&<label>{t.base} <select value={useSaved?'final':baseTake?.id ?? 'original'} disabled={saving} onChange={e=>{invalidate();setBaseId(e.target.value)}}>
      <option value="original">{t.original}</option>
      {final&&<option value="final">{t.saved}</option>}
      {takes.map((x,i)=>x.id!==donor?.id?<option value={x.id} key={x.id}>{t.take} {takes.length-i}</option>:null)}
    </select></label>}
    {!donor&&<p>{t.noTake}</p>}
    {donor&&effectiveMode!=='unchanged'&&<label>{t.donor} <select value={donor.id} disabled={saving} onChange={e=>{invalidate();if(e.target.value===baseId)setBaseId(donor?.id ?? 'original');setDonorId(e.target.value)}}>
      {takes.map((x,i)=><option value={x.id} key={x.id}>{t.take} {takes.length-i} · {x.creator_name} · {new Date(x.created_at).toLocaleTimeString()}</option>)}</select></label>}
    {buffers.length===0&&!error&&<p role="status">{t.loading}</p>}
    {effectiveMode==='splice'&&buffers.length===2&&<><p>{t.pick}</p>
      <WaveSelection title={t.base+' · '+baseLabel} buffer={buffers[0]} range={a} change={v=>{invalidate();setA(v)}} listen={()=>void audition(buffers[0],a).catch(e=>setError(e.message))} t={t}/>
      <WaveSelection title={t.donor+' · '+donorLabel} buffer={buffers[1]} range={b} change={v=>{invalidate();setB(v)}} listen={()=>void audition(buffers[1],b).catch(e=>setError(e.message))} t={t}/></>}
    <button className="vr-button primary" disabled={!buffers.length||saving} onClick={makePreview}>▶ {t.preview}</button>
    {preview&&previewUrl&&<div><audio src={previewUrl} controls preload="metadata" onPlay={stop}/>
      <button className="vr-button accept" disabled={saving||!canSave||preview===final} onClick={()=>void save()}>{final?t.replace:t.save}</button></div>}
    {error&&<p className="vr-error" role="alert">{error}</p>}
    {final&&finalUrl&&<div><strong>{t.saved}</strong> · <bdi>{file}</bdi><audio controls src={finalUrl} onPlay={stop}/>
      <a download={file} href={finalUrl}>{t.download}</a></div>}
  </div>
}
