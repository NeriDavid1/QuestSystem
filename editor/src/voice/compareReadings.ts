/** Compare what was said. Punctuation, layout and Hebrew vowel marks often differ in transcripts. */
function spokenWords(text: string) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/gu, '')
    .replace(/['’״"׳]/gu, '')
    .match(/[\p{L}\p{N}]+/gu) ?? []
}

export function matchesScript(reading: string, script: string) {
  if (/\[\s*\?\s*\]/u.test(reading)) return false
  const heard = spokenWords(reading)
  const expected = spokenWords(script)
  return expected.length > 0 && heard.length === expected.length && heard.every((word, i) => word === expected[i])
}

/** Longest common subsequence keeps word-level edits aligned, including punctuation and niqqud. */
export function markSpeechEdits(before: string, after: string) {
  const a = before.trim().split(/\s+/u)
  const b = after.trim().split(/\s+/u)
  const width = b.length + 1
  const lengths = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i*width+j] = a[i] === b[j] ? 1 + lengths[(i+1)*width+j+1] : Math.max(lengths[(i+1)*width+j], lengths[i*width+j+1])
  const original = a.map(word => ({ word, changed: true }))
  const proposed = b.map(word => ({ word, changed: true }))
  let i = 0, j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { original[i++].changed = false; proposed[j++].changed = false }
    else if (lengths[(i+1)*width+j] >= lengths[i*width+j+1]) i++
    else j++
  }
  return { original, proposed, changed: original.some(x => x.changed) || proposed.some(x => x.changed) }
}
