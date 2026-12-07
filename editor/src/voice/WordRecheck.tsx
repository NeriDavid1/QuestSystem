import { useEffect, useMemo, useRef, useState } from 'react'
import { useBlobUrl } from './WordSpliceEditor'
import { estimateWindow, excerptWav, loadRecording, recheckWord, selectableWords, type WordReport } from './wordExcerptReview'

const labels = {
  en: { title: 'Recheck a word', pick: 'Select a word in this recording', start: 'From (s)', end: 'To (s)', range: 'Estimated excerpt. Listen and adjust to include the word and its neighbours.', run: 'Check selected word', busy: 'Listening…', loading: 'Loading recording…', key: 'Add your personal OpenAI key under API keys.', blind: 'Heard without the script', guided: 'Target heard with the script', clear: 'Sounds clear', review: 'Listen again', repair: 'Suggested repair', use: 'Use in recording field', direction: 'Suggested ElevenLabs text', invalid: 'Choose an end time after the start, within this recording.', unavailable: 'Could not open this recording.' },
  he: { title: 'בדיקה חוזרת של מילה', pick: 'בחרו מילה בהקלטה הזאת', start: 'התחלה (שניות)', end: 'סיום (שניות)', range: 'זהו קטע משוער. אפשר להאזין ולכוון כך שיכלול את המילה ואת המילים הסמוכות.', run: 'בדיקת המילה שנבחרה', busy: 'מקשיב…', loading: 'טוען הקלטה…', key: 'יש להוסיף מפתח OpenAI אישי דרך מפתחות API.', blind: 'מה נשמע ללא התסריט', guided: 'המילה שנשמעה עם התסריט', clear: 'ההגייה ברורה', review: 'כדאי להקשיב', repair: 'מומלץ לתקן', use: 'העברה לשדה ההקלטה', direction: 'טקסט מוצע ל־ElevenLabs', invalid: 'בחרו זמן סיום אחרי ההתחלה ובתוך ההקלטה.', unavailable: 'טעינת ההקלטה נכשלה.' },
}
interface Props { url: string; script: string; subtitle: string; lang: 'en' | 'he'; apiKey: string; note: string; onUse: (text: string) => void }

export function WordRecheck(props: Props) {
  const [open, setOpen] = useState(false)
  return <div className="vr-word"><button type="button" className="vr-button" aria-expanded={open} onClick={() => setOpen(!open)}>{labels[props.lang].title}</button>
    {open && <WordPanel {...props} />}
  </div>
}

function WordPanel({ url, script, subtitle, lang, apiKey, note, onUse }: Props) {
  const t = labels[lang]
  const words = useMemo(() => selectableWords(subtitle), [subtitle])
  const [index, setIndex] = useState<number | null>(null)
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null)
  const [loadError, setLoadError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    loadRecording(url, controller.signal).then(b => { if (!controller.signal.aborted) setBuffer(b) })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true) })
    return () => controller.abort()
  }, [url])
  return <div className="vr-word-panel">
    <strong>{t.pick}</strong>
    <div className="vr-recheck-words" dir="auto">{words.map((word, i) => <button key={i} type="button" className="vr-button" aria-pressed={index === i} onClick={() => setIndex(i)}>{word}</button>)}</div>
    {loadError ? <p role="alert">{t.unavailable}</p> : !buffer && <small role="status">{t.loading}</small>}
    {index !== null && buffer && <ExcerptCheck key={JSON.stringify([index,lang,script,note])} {...{words,index,buffer,lang,apiKey,script,note,onUse}} />}
  </div>
}

function ExcerptCheck({ words, index, buffer, lang, apiKey, script, note, onUse }: Pick<Props,'lang'|'apiKey'|'script'|'note'|'onUse'> & {words: string[]; index: number; buffer: AudioBuffer}) {
  const t = labels[lang]
  const initial = estimateWindow(words, index, buffer.duration)
  const [start, setStart] = useState(String(initial.start))
  const [end, setEnd] = useState(String(initial.end))
  const [report, setReport] = useState<WordReport | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const clip = useMemo(() => {
    const a = Number(start), b = Number(end)
    if (!start || !end || !Number.isFinite(a+b) || a<0 || b>buffer.duration || Math.round(a*buffer.sampleRate)>=Math.round(b*buffer.sampleRate)) return null
    return excerptWav(buffer, { start: a, end: b })
  }, [buffer,start,end])
  const preview = useBlobUrl(clip)
  function update(set: (v: string) => void, value: string) {
    set(value); setReport(null); setError('')
  }
  async function run() {
    if (!apiKey || !clip || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true); setReport(null); setError('')
    try {
      const result = await recheckWord(apiKey, clip, words, index, script, lang, note, controller.signal)
      if (!controller.signal.aborted) setReport(result)
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e)) }
    finally { pending.current = null; if (!controller.signal.aborted) setBusy(false) }
  }
  return <>
    <small>{t.range}</small>
    <div className="vr-word-times">{([[t.start,start,setStart],[t.end,end,setEnd]] as const).map(([label,value,set]) =>
      <label key={label}>{label}<input type="number" min="0" max={buffer.duration} step="any" disabled={busy} value={value} onChange={e => update(set,e.target.value)} /></label>)}</div>
    {clip && preview ? <audio src={preview} controls preload="metadata" /> : !clip && <small>{t.invalid}</small>}
    {!apiKey && <small>{t.key}</small>}
    <button type="button" className="vr-button" disabled={busy || !apiKey || !clip} onClick={() => void run()}>{busy?t.busy:t.run}</button>
    {error && <p role="alert" className="vr-error">{error}</p>}
    {report && <div aria-live="polite"><p><b>{t.blind}</b> · <bdi>{report.blind}</bdi></p>
      <p><b>{t.guided}</b> · <bdi>{report.heard}</bdi></p><p><b>{t[report.status]}</b> · {report.explanation}</p>
      {report.disagreement && <small>{lang === 'he' ? 'שתי הבדיקות נבדלות בזיהוי המילה. כדאי להאזין לקטע.' : 'The two readings differ on the selected word. Listen to the excerpt.'}</small>}
      {report.status !== 'clear' && report.tts && report.tts !== script && <><b>{t.direction}</b><p dir="auto">{report.tts}</p><button type="button" className="vr-button" onClick={() => onUse(report.tts)}>{t.use}</button></>}
    </div>}
  </>
}
