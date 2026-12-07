import { useRef, useState } from 'react'
import { WordRecheck } from './WordRecheck'
import { matchesScript, markSpeechEdits } from './compareReadings'
import { supabase } from '../lib/supabase'
import { usePersonalKey } from './PersonalKey'
import { checkWithPersonalKey } from './personalReview'
import { releasedNoa } from './releasedRecording'
import { sampleMode } from './sampleMode'
import type { VoiceItem, VoiceTake } from './voiceReview'

export interface Check {
  delivery_en?: string
  delivery_he?: string
  reviewer_note?: string
  model: string
  blind: string
  heard: string
  status: 'clear' | 'review' | 'repair'
  explanation_en: string
  explanation_he: string
  focus: string
  start: number | null
  end: number | null
  tts: string
}

const checks = new Map<string, Check>()
const labels = {
  he: { title: 'בדיקת הגייה', run: 'בדיקה עם GPT-Audio', busy: 'מקשיב להקלטה…', first: 'שמיעה ללא תסריט', second: 'שמיעה עם התסריט', clear: 'ההגייה ברורה', review: 'כדאי להקשיב', repair: 'מומלץ לתקן', listen: 'ניגון הקטע', draft: 'טקסט מוצע ל־ElevenLabs', use: 'העברה לשדה ההקלטה', again: 'בדיקה חוזרת', error: 'הבדיקה לא הושלמה', noService: 'שירות הבדיקה לא מחובר.', compare: 'אם שתי ההאזנות שונות, מומלץ להקשיב לפני שמחליפים הקלטה.' },
  en: { title: 'Pronunciation review', run: 'Check with GPT-Audio', busy: 'Listening to the recording…', first: 'Heard without the script', second: 'Heard with the script', clear: 'Sounds clear', review: 'Listen again', repair: 'Suggested repair', listen: 'Play excerpt', draft: 'Suggested ElevenLabs text', use: 'Use in recording field', again: 'Check again', error: 'Check incomplete', noService: 'Review service is not connected.', compare: 'If the readings differ, listen before replacing the take.' },
}

export function PronunciationCheck({ item, legacy = false, take, url, finalUrl, onUse }: {
  item: VoiceItem; legacy?: boolean; take?: VoiceTake; url?: string; finalUrl?: string; onUse: (text: string) => void
}) {
  const personal = usePersonalKey()
  const id = JSON.stringify([finalUrl, item.clip_path, item.take_hash, legacy, take?.id, item.on_screen_text, take?.text ?? item.tts_text])
  const [result, setResult] = useState(() => checks.get(id) ?? (sampleMode && !legacy && !take && !finalUrl ? item.sample_check : undefined))
  const [note, setNote] = useState(result?.reviewer_note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lang, setLang] = useState<'en' | 'he'>(() => localStorage.getItem('voiceReview.checkLanguage') === 'en' ? 'en' : 'he')
  const excerpt = useRef<HTMLAudioElement>(null)
  const t = labels[lang]
  const he = lang === 'he'
  const script = take?.text ? take.text.replace(/\[[^\]]*\]/gu, '') : item.on_screen_text
  const original = take?.text || item.tts_text || item.on_screen_text
  const edits = result ? markSpeechEdits(original, result.tts) : null
  const renderWords = (words: { word: string; changed: boolean }[]) => words.map(({word, changed}, i) =>
    <span key={i}>{i > 0 && ' '}{changed ? <mark>{word}</mark> : word}</span>)
  const run = async () => {
    setBusy(true)
    setError('')
    const body = { clip_path: item.clip_path, take_hash: item.take_hash, legacy, take_id: take?.id, reviewer_note: note.trim() }
    try {
      let data: Check
      if (personal.key && url) {
        data = await checkWithPersonalKey(personal.key, url, item.on_screen_text, original, note.trim())
      } else if (sampleMode && !finalUrl) {
        const res = await fetch('/voice-samples/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        if (!res.ok) throw new Error((await res.json()).error || t.noService)
        data = await res.json()
      } else {
        throw new Error(t.noService)
      }
      if (!data?.blind || !data.heard || !data.tts) throw new Error(t.error)
      data = { ...data, reviewer_note: note.trim() }
      checks.set(id, data)
      setResult(data)
    } catch (e) { setError(e instanceof Error ? e.message : t.error) }
    finally { setBusy(false) }
  }
  const playExcerpt = async () => {
    const player = excerpt.current
    if (!player || result?.start == null) return
    try {
      document.querySelectorAll('audio').forEach(el => { if (el !== player) el.pause() })
      player.currentTime = result.start
      await player.play()
    } catch { setError(lang === 'he' ? 'לא ניתן לנגן את הקטע.' : 'Could not play the excerpt.') }
  }
  return <section className="vr-check" dir={lang === 'he' ? 'rtl' : 'ltr'} lang={lang}>
    <div className="vr-newtakes-head"><strong>{t.title}</strong>
      <select aria-label="Review language / שפת הבדיקה" value={lang} onChange={e => {
        const next = e.target.value === 'en' ? 'en' : 'he'
        setLang(next); localStorage.setItem('voiceReview.checkLanguage', next)
      }}><option value="he">עברית</option><option value="en">English</option></select></div>
    <label className="vr-note">{he ? 'הערה ל־GPT על ההגייה (לא חובה)' : 'Pronunciation note for GPT (optional)'}
      <textarea dir="auto" maxLength={500} rows={2} value={note} disabled={busy} onChange={e => setNote(e.target.value)}
        placeholder={he ? 'למשל: בדקו את העיצור הראשון במילה.' : 'For example: listen closely to the first consonant.'} />
      <small>{he ? 'ההערה תישלח רק בהאזנה עם התסריט.' : 'Used only in the listening pass with the script.'}</small>
    </label>
    {!personal.key && (!sampleMode || finalUrl) && <small>{he ? 'יש להוסיף מפתח OpenAI אישי דרך מפתחות API.' : 'Add your personal OpenAI key under API keys.'}</small>}
    <button className="vr-button" disabled={busy || !url || (!personal.key && (!sampleMode || !!finalUrl)) || (!supabase && !sampleMode && item.clip_path !== releasedNoa.clip_path)} onClick={() => void run()}>{busy ? t.busy : result ? t.again : t.run}</button>
    {url && <WordRecheck key={id + url} url={url} script={original} subtitle={script} lang={lang} apiKey={personal.key} note={note} onUse={onUse} />}
    {error && <p role="alert" className="vr-error">{t.error} · {error}</p>}
    {result && <div aria-live="polite">
      <small>{result.model} · {lang === 'he' ? 'תוצאת בדיקה שמורה' : 'Recorded check'}</small>
      <div className="vr-readings">{[[t.first, result.blind], [t.second, result.heard]].map(([label,text]) => {
        const pass = matchesScript(text, script)
        const differences = pass ? null : markSpeechEdits(script, text, true)
        return <div key={label}><b>{label}</b><span className={'vr-match ' + (pass ? 'pass' : 'fail')}>
          {pass ? '✓' : '✕'} {he ? (pass ? 'תואם לתסריט' : 'שונה מהתסריט') : (pass ? 'Matches script' : 'Differs from script')}
        </span><p dir="auto">{differences ? renderWords(differences.proposed) : text}</p>
          {differences && <><small>{he ? 'בתסריט' : 'In the script'}</small><p dir="auto">{renderWords(differences.original)}</p></>}
        </div>
      })}</div>
      <p><b>{t[result.status]}</b> · {lang === 'he' ? result.explanation_he : result.explanation_en}</p>
      {result.focus && <p dir="auto">“{result.focus}”</p>}
      {result.start != null && result.end != null && <><button className="vr-button" onClick={() => void playExcerpt()}>▶ {t.listen} · {result.start.toFixed(1)}–{result.end.toFixed(1)} s</button>
        <audio ref={excerpt} src={url} preload="metadata" onTimeUpdate={e => { if (result.end != null && e.currentTarget.currentTime >= result.end) e.currentTarget.pause() }} /></>}
      <small>{t.compare}</small>
      <p><b>{he ? 'הנחיית הגייה לדיבוב הבא' : 'Direction for the next take'}</b></p>
      <p>{(he ? result.delivery_he : result.delivery_en) ||
        (he ? 'הריצו בדיקה חוזרת לקבלת הנחיית הגייה.' : 'Run the check again for a pronunciation direction.')}</p>
      <p><b>{he ? 'טקסט ההקלטה הנוכחית' : 'Current recording text'}</b></p>
      <p className="vr-tts" dir="auto">{edits && renderWords(edits.original)}</p>
      <p><b>{t.draft}</b></p><p className="vr-tts" dir="auto">{edits && renderWords(edits.proposed)}</p>
      {!edits?.changed && <small>{he ? 'טקסט ההקלטה ללא שינוי.' : 'Recording text is unchanged.'}</small>}
      <button className="vr-button" onClick={() => onUse(result.tts)}>{t.use}</button>
    </div>}
  </section>
}
