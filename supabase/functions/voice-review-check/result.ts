export function parseAssessment(raw: string, voiceScript: string) {
  const v = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ''))
  if (!v || !['clear', 'review', 'repair'].includes(v.status) ||
    ['heard', 'explanation_en', 'explanation_he', 'delivery_en', 'delivery_he', 'tts'].some(k => typeof v[k] !== 'string' || !v[k].trim()) ||
    typeof v.focus !== 'string') throw new Error('Invalid assessment')
  const span = Number.isFinite(v.start) && Number.isFinite(v.end) && v.start >= 0 && v.end > v.start
  return { status: v.status as 'clear' | 'review' | 'repair', heard: String(v.heard), focus: String(v.focus),
    explanation_en: String(v.explanation_en), explanation_he: String(v.explanation_he),
    delivery_en: String(v.delivery_en), delivery_he: String(v.delivery_he),
    start: span ? Number(v.start) : null, end: span ? Number(v.end) : null, tts: v.status === 'clear' ? voiceScript : String(v.tts).trim() }
}
