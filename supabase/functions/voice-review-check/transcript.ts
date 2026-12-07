/** Compare what was said. Punctuation, layout and Hebrew vowel marks often differ in transcripts. */
// Count an explicit contradiction in vowel sounds, while accepting unpointed transcripts.
const vowelSounds: Record<string, string> = {
  'ִ': 'i', 'ֵ': 'e', 'ֶ': 'e', 'ֱ': 'e', 'ַ': 'a', 'ָ': 'a', 'ֲ': 'a',
  'ֹ': 'o', 'ׇ': 'o', 'ֳ': 'o', 'ֻ': 'u',
}

export function spokenWords(text: string) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/['’״"׳]/gu, '')
    .match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? []
}

export function sameSpokenWord(left: string, right: string) {
  if (left === right) return true
  const letters = (word: string) => word.match(/[^\p{M}]\p{M}*/gu) ?? []
  const a = letters(left), b = letters(right)
  return a.length === b.length && a.every((char, i) => {
    const other = b[i]
    if (char[0] !== other[0]) return false
    const vowel = vowelSounds[char.match(/[ֱֲֳִֵֶַָׇֹֻ]/u)?.[0] ?? '']
    const otherVowel = vowelSounds[other.match(/[ֱֲֳִֵֶַָׇֹֻ]/u)?.[0] ?? '']
    return !vowel || !otherVowel || vowel === otherVowel
  })
}

export function matchesScript(reading: string, script: string) {
  if (/\[\s*\?\s*\]/u.test(reading)) return false
  const heard = spokenWords(reading)
  const expected = spokenWords(script)
  return expected.length > 0 && heard.length === expected.length && heard.every((word, i) => sameSpokenWord(word, expected[i]))
}
