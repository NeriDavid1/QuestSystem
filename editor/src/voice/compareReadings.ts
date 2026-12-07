import { matchesScript, sameSpokenWord, spokenWords } from '../../../supabase/functions/voice-review-check/transcript'

export { matchesScript }

/** Longest common subsequence keeps word-level edits aligned, including punctuation and niqqud. */
export function markSpeechEdits(before: string, after: string, spoken = false) {
  const a = before.trim().split(/\s+/u)
  const b = after.trim().split(/\s+/u)
  const comparable = (token: string) => {
    const words = spokenWords(token)
    return words.length === 1 && !token.includes('[?]') ? words[0] : undefined
  }
  const left = spoken ? a.map(comparable) : []
  const right = spoken ? b.map(comparable) : []
  const same = (i: number, j: number) => a[i] === b[j] ||
    (left[i] !== undefined && right[j] !== undefined && sameSpokenWord(left[i], right[j]))
  const width = b.length + 1
  const lengths = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i*width+j] = same(i, j) ? 1 + lengths[(i+1)*width+j+1] : Math.max(lengths[(i+1)*width+j], lengths[i*width+j+1])
  const original = a.map(word => ({ word, changed: true }))
  const proposed = b.map(word => ({ word, changed: true }))
  let i = 0, j = 0
  while (i < a.length && j < b.length) {
    if (same(i, j)) { original[i++].changed = false; proposed[j++].changed = false }
    else if (lengths[(i+1)*width+j] >= lengths[i*width+j+1]) i++
    else j++
  }
  return { original, proposed, changed: original.some(x => x.changed) || proposed.some(x => x.changed) }
}
