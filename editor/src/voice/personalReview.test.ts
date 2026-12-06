import { afterEach, expect, it, vi } from 'vitest'
import { checkWithPersonalKey } from './personalReview'
afterEach(() => vi.unstubAllGlobals())

it('keeps the key on OpenAI, sends a blind pass first, then the script and note', async () => {
  const result = { status: 'clear', heard: 'guided', focus: '', start: null, end: null,
    delivery_en: 'Keep it', delivery_he: 'כן', explanation_en: 'Clear', explanation_he: 'ברור', tts: 'line' }
  const requests: RequestInit[] = []
  const mock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === '/one.wav') {
      expect(options?.headers).toBeUndefined()
      return new Response('RIFFbytes')
    }
    expect(url).toBe('https://api.openai.com/v1/chat/completions')
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer test-only' })
    requests.push(options!)
    const content = JSON.stringify(requests.length === 1 ? { heard: 'blind reading' } : result)
    return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] })
  })
  vi.stubGlobal('fetch', mock)
  const check = await checkWithPersonalKey('test-only', '/one.wav', 'unique subtitle', 'original script', 'private note')
  expect(requests).toHaveLength(2)
  expect(requests[0].body).not.toContain('unique subtitle')
  expect(requests[0].body).not.toContain('private note')
  expect(requests[1].body).toContain('private note')
  expect(requests[1].body).toContain('blind reading')
  expect(check).toMatchObject({ heard: 'guided', blind: 'blind reading', tts: 'original script' })
})
