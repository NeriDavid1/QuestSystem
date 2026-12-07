import { useEffect, useRef, useState } from 'react'
import batch from './tobiasDec7.json'
import { supabase } from '../lib/supabase'
import { useBlobUrl } from './WordSpliceEditor'
import type { VoiceItem } from './voiceReview'
import './tobiasComparison.css'

export const tobiasComparisonUrl = '?review=tobias-25'
const groups = ['all', 'replace', 'keep', 'listen'] as const
type Group = typeof groups[number]
type Entry = typeof batch[number]
const copy = {
  he: {
    title: 'סבא טוביאס · השוואת הקלטות', all: 'כל ההקלטות', replace: 'עם דיבוב מתוקן', keep: 'המקור נשמר',
    listen: 'להאזנה ידנית', before: 'המקור שנבדק', after: 'הדיבוב המתוקן', recommendation: 'המלצת GPT',
    keepNote: 'GPT המליץ לשמור את ההקלטה המקורית.', listenNote: 'שם האות E נשמע בחלק מהבדיקות כמו I. טרם נבחר דיבוב סופי.',
    failure: 'לא ניתן לטעון את הגרסה שנבדקה.', changed: 'הקובץ השתנה מאז הבדיקה.', loading: 'טוען הקלטה…',
    retry: 'לנסות שוב', open: 'פתיחת המשפט בעורך', back: 'לכל ההקלטות', subtitle: 'טקסט במשחק',
  },
  en: {
    title: 'Grandpa Tobias · Compare recordings', all: 'All recordings', replace: 'Corrected take', keep: 'Original kept',
    listen: 'Needs listening', before: 'Original reviewed', after: 'Corrected take', recommendation: 'GPT recommendation',
    keepNote: 'GPT recommended keeping the original recording.', listenNote: 'Listeners disagreed on E versus I. A final take has yet to be selected.',
    failure: 'The reviewed recording could not be loaded.', changed: 'The recording has changed since this review.', loading: 'Loading audio…',
    retry: 'Retry', open: 'Open line in editor', back: 'All voice reviews', subtitle: 'Game script',
  },
}
type Lang = keyof typeof copy
async function hex(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
}
function Player({ entry, final, lang }: {entry: Entry; final: boolean; lang: Lang}) {
  const labels = copy[lang]
  const [blob, setBlob] = useState<Blob | null>(null)
  const [problem, setProblem] = useState<'changed' | 'failure' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const url = useBlobUrl(blob)
  useEffect(() => {
    let active = true
    setProblem(null)
    setBlob(null)
    async function load() {
      if (!supabase) throw Error()
      const path = final ? 'finals/' + await hex(new TextEncoder().encode(entry.clip).buffer) + '/selected.wav' : entry.original
      const { data, error } = await supabase.storage.from('voice-review').download(path)
      if (error || !data) throw Error()
      if (await hex(await data.arrayBuffer()) !== (final ? entry.wavHash : entry.originalHash)) {
        if (active) setProblem('changed')
      } else if (active) setBlob(data)
    }
    void load().catch(() => { if (active) setProblem('failure') })
    return () => { active = false }
  }, [entry, final, attempt])
  const name = final ? labels.after : labels.before
  return <section className="tb-player"><h3>{name}</h3>{problem
    ? <p role="alert">{labels[problem]} <button className="vr-link" onClick={() => setAttempt(n => n + 1)}>{labels.retry}</button></p>
    : url ? <audio aria-label={name} controls preload="metadata" src={url} /> : <p role="status">{labels.loading}</p>}</section>
}
function name(entry: Entry) { return entry.clip.split('/').pop()!.replace(/\.mp3$/, '') }
export function TobiasComparison({ items, onOpenLine }: {items: VoiceItem[]; onOpenLine: (item: VoiceItem) => void}) {
  const [lang,setLang] = useState<Lang>('he')
  const [group,setGroup] = useState<Group>('all')
  const [selected,setSelected] = useState(batch.find(row => row.outcome === 'replace')!.clip)
  const labels = copy[lang]
  const rows = batch.filter(row => group === 'all' || row.outcome === group)
  const entry = rows.find(row => row.clip === selected) ?? rows[0]
  const item = items.find(row => row.clip_path === entry.clip)
  const area = useRef<HTMLElement>(null)
  return <main className="tb-review" dir={lang === 'he' ? 'rtl' : 'ltr'} lang={lang}>
    <header><a href="voice.html">{labels.back}</a><button className="vr-link" onClick={() => setLang(lang === 'he' ? 'en' : 'he')}>{lang === 'he' ? 'English' : 'עברית'}</button></header>
    <h1>{labels.title}</h1>
    <div className="tb-filters" role="group" aria-label={labels.recommendation}>{groups.map(key =>
      <button className="vr-button" key={key} aria-pressed={key === group} onClick={() => setGroup(key)}>{labels[key]} ({key === 'all' ? batch.length : batch.filter(r => r.outcome === key).length})</button>)}</div>
    <div className="tb-layout"><nav aria-label={labels.all}>{rows.map(row => {
      const text = items.find(x => x.clip_path === row.clip)?.on_screen_text
      return <button key={row.clip} aria-current={row.clip === entry.clip ? 'true' : undefined} onClick={() => setSelected(row.clip)}>
        <strong dir="auto">{text || name(row)}</strong><small><bdi>{name(row)}</bdi> · {labels[row.outcome as Group]}</small>
      </button>
    })}</nav><article ref={area} onPlayCapture={event => {area.current?.querySelectorAll('audio').forEach(audio => { if (audio !== event.target) audio.pause() })}}>
      <small>{labels.recommendation} · <strong>{labels[entry.outcome as Group]}</strong></small>
      <h2 dir="auto">{name(entry)}</h2>
      {item && <><h3>{labels.subtitle}</h3><p dir="auto">{item.on_screen_text}</p></>}
      <div className="tb-players" key={entry.clip}><Player entry={entry} final={false} lang={lang}/>
        {entry.outcome === 'replace' && <Player entry={entry} final lang={lang}/>}</div>
      {entry.outcome === 'keep' && <p>{labels.keepNote}</p>}{entry.outcome === 'listen' && <p>{labels.listenNote}</p>}
      {item && <button className="vr-button" onClick={() => onOpenLine(item)}>{labels.open}</button>}
    </article></div></main>
}
