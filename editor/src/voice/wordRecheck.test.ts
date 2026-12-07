import { afterEach, expect, it, vi } from 'vitest'
import { estimateWindow, excerptWav, recheckWord, selectableWords } from './wordExcerptReview'

afterEach(() => vi.unstubAllGlobals())

it('selects each occurrence in mixed language, omits acting cues and keeps vowel marks', () => {
  const words = selectableWords('[confused] הָפוּךְ? B, הָפוּךְ!')
  expect(words).toEqual(['הָפוּךְ','B','הָפוּךְ'])
  const first = estimateWindow(words,0,7), last = estimateWindow(words,2,7)
  expect(first.start).toBe(0); expect(last.end).toBe(7)
  expect(last.start).toBeGreaterThan(first.start)
})

it('encodes just the requested samples in the WAV used for playback and review', async () => {
  const buffer = { sampleRate: 100, length: 100, numberOfChannels: 1,
    getChannelData: () => Float32Array.from({ length: 100 }, (_, i) => i >= 50 ? .5 : 0) }
  const bytes = new DataView(await excerptWav(buffer, {start: .45,end: .55}).arrayBuffer())
  expect(bytes.byteLength).toBe(64)
  expect(bytes.getInt16(44,true)).toBe(0); expect(bytes.getInt16(54,true)).toBe(16384)
})

it('sends the identical excerpt twice, keeping the target and previous reading out of the blind request', async () => {
  const clip = new Blob(['RIFFselected'], {type:'audio/wav'})
  const requests: RequestInit[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    requests.push(options)
    if (requests.length === 1) {
      expect(url).toBe('https://api.openai.com/v1/audio/transcriptions')
      const form = options.body as FormData
      expect([...form.keys()]).toEqual(['model','file'])
      expect(form.get('model')).toBe('gpt-transcribe')
      expect(await (form.get('file') as File).text()).toBe(await clip.text())
      return Response.json({text:'כפוך עכשיו'})
    }
    const body = JSON.parse(String(options.body))
    expect(body.messages[0].content[1].text).toContain('הפוך')
    expect(body.messages[0].content[1].text).not.toContain('כפוך')
    expect(atob(body.messages[0].content[2].input_audio.data)).toBe('RIFFselected')
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({
      heard:'הפוך',status:'clear',explanation:'Clear in context.',tts:'',
    })}}]})
  }))
  const result = await recheckWord('fixture',clip,['הפוך','עכשיו'],0,'הפוך עכשיו','en','',new AbortController().signal)
  expect(result).toMatchObject({blind:'כפוך עכשיו',status:'review',disagreement:true})
  expect(requests).toHaveLength(2)
})

it('stops before GPT-Audio when transcription access is denied', async () => {
  const fetcher = vi.fn(async () => new Response(null,{status:403}))
  vi.stubGlobal('fetch', fetcher)
  await expect(recheckWord('fixture',new Blob(['audio']),['word'],0,'word','en','',new AbortController().signal)).rejects.toThrow('403')
  expect(fetcher).toHaveBeenCalledTimes(1)
})
