import prompts from '../../../supabase/functions/voice-review-check/prompts.json'
import { parseAssessment } from '../../../supabase/functions/voice-review-check/result'

const model = 'gpt-audio-1.5'

export async function audioListener(key: string, blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const format = String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' ? 'wav' : 'mp3'
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  const audio = { type: 'input_audio', input_audio: { data: btoa(binary), format } }
  return async function listen(prompt: string, context?: object, signal?: AbortSignal) {
    const content = [{ type: 'text', text: prompt }, ...(context ? [{ type: 'text', text: JSON.stringify(context) }] : []), audio]
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90000)]) : AbortSignal.timeout(90000),
      body: JSON.stringify({ model, modalities: ['text'], messages: [{ role: 'user', content }] }),
    })
    if (!response.ok) {
      const hint = response.status === 401 ? 'OpenAI rejected this key. Replace it under API keys → OpenAI.' :
        [403, 404].includes(response.status) ? 'Check access to GPT-Audio and Chat Completions.' :
        response.status === 429 ? 'Check OpenAI quota and rate limits.' : 'Try again.'
      throw Error('OpenAI HTTP ' + response.status + ' · ' + hint)
    }
    const choice = (await response.json()).choices?.[0]
    if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string') throw Error('Incomplete GPT-Audio response.')
    return choice.message.content as string
  }
}

/** The key is used only on the two requests to OpenAI, never to fetch the clip. */
export async function checkWithPersonalKey(key: string, url: string, subtitle: string, script: string, note: string) {
  const source = await fetch(url)
  if (!source.ok) throw Error('Could not load this recording.')
  const blob = await source.blob()
  if (!blob.size || blob.size > 12 * 1024 * 1024) throw Error('Choose a recording up to 12 MB.')
  const listen = await audioListener(key, blob)
  const first = await listen(prompts.blind)
  const blind = JSON.parse(first.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '')).heard
  if (typeof blind !== 'string' || !blind.trim()) throw Error('Missing blind transcript.')
  const guided = await listen(prompts.guided, { subtitle, voice_script: script, blind_transcript: blind, reviewer_note: note })
  return { model, blind, ...parseAssessment(guided, script, blind, subtitle) }
}
