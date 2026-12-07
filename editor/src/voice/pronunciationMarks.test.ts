import { describe, expect, it } from 'vitest'
import { matchesScript, markSpeechEdits } from './compareReadings'
describe('Voice Review transcript marks', () => {
  it('ignores punctuation, case and Hebrew pointing while checking letters', () => {
    expect(matchesScript('הָפוּךְ? הא! כמו NOODLES.', 'הפוך הא, כמו noodles')).toBe(true)
    expect(matchesScript('כפור?', 'הפוך?')).toBe(false)
    expect(matchesScript('והיא אומרת הממ כמו noodles', 'והיא אומרת נ כמו noodles')).toBe(false)
    expect(matchesScript('כמו [?] noodles', 'כמו noodles')).toBe(false)
  })
  it('flags explicitly different vowels and highlights the affected word only', () => {
    expect(matchesScript('סֵפֶר', 'סָפַר')).toBe(false)
    expect(matchesScript('סֵפֶר', 'ספר')).toBe(true)
    const result = markSpeechEdits('הנה סֵפֶר.', 'הִנֵּה סָפַר!', true)
    expect(result.proposed.filter(w => w.changed).map(w => w.word)).toEqual(['סָפַר!'])
  })
  it('shows subtler changes in the text for synthesis', () => {
    const changes = markSpeechEdits('[excited] הפוך? אז נחפש מראה!', 'הָפוּךְ? אז נחפש מראה!')
    expect(changes.original.filter(x=>x.changed).map(x=>x.word)).toEqual(['[excited]', 'הפוך?'])
    expect(changes.proposed.filter(x=>x.changed).map(x=>x.word)).toEqual(['הָפוּךְ?'])
    expect(markSpeechEdits('שלום עולם', 'שלום עולם').changed).toBe(false)
  })
})
