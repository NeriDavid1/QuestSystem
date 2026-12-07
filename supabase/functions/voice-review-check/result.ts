import { matchesScript } from './transcript.ts'

export function parseAssessment(raw: string, voiceScript: string, blind: string, subtitle: string) {
  const v = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ''))
  if (!v || !['clear', 'review', 'repair'].includes(v.status) ||
    ['heard', 'explanation_en', 'explanation_he', 'delivery_en', 'delivery_he', 'tts'].some(k => typeof v[k] !== 'string' || !v[k].trim()) ||
    typeof v.focus !== 'string') throw new Error('Invalid assessment')
  // Accept either the authored subtitle or its deliberate TTS respelling.
  const spokenScript = voiceScript.replace(/\[[^\]]*\]/gu, ' ')
  const sameWording = matchesScript(subtitle, spokenScript)
  const expected = (reading: string) => sameWording
    ? matchesScript(reading, subtitle) && matchesScript(reading, spokenScript)
    : matchesScript(reading, subtitle) || matchesScript(reading, spokenScript)
  const conflictingVowels = matchesScript(blind.replace(/\p{M}/gu, ''), v.heard) && !matchesScript(blind, v.heard)
  if (v.status === 'clear' && (conflictingVowels || !expected(blind) || !expected(v.heard))) {
    v.status = 'review'
    v.explanation_en = 'The transcript differs from the intended line or contains an unclear word. Listen before deciding whether to replace it.'
    v.explanation_he = 'התמלול שונה מהשורה הצפויה או שיש בו מילה לא ברורה. כדאי להקשיב לפני שמחליטים אם להחליף את ההקלטה.'
    v.delivery_en = 'Check the disputed word against the recording before changing the voice text.'
    v.delivery_he = 'כדאי לבדוק את המילה שבמחלוקת בהקלטה לפני שמשנים את טקסט הדיבוב.'
    v.tts = voiceScript
  }
  const span = Number.isFinite(v.start) && Number.isFinite(v.end) && v.start >= 0 && v.end > v.start
  return { status: v.status as 'clear' | 'review' | 'repair', heard: String(v.heard), focus: String(v.focus),
    explanation_en: String(v.explanation_en), explanation_he: String(v.explanation_he),
    delivery_en: String(v.delivery_en), delivery_he: String(v.delivery_he),
    start: span ? Number(v.start) : null, end: span ? Number(v.end) : null, tts: v.status === 'clear' ? voiceScript : String(v.tts).trim() }
}
