// Checks the selected private game recording. The browser only identifies a line/take.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import prompts from './prompts.json' with { type: 'json' }
import { parseAssessment } from './result.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: cors })
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (request.method !== 'POST') return reply({ error: 'POST required' }, 405)
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: request.headers.get('Authorization') ?? '' } },
  })
  const { data: { user } } = await client.auth.getUser()
  if (!user) return reply({ error: 'Sign in to Voice Review.' }, 401)
  const input = await request.json().catch(() => null)
  if (!input || typeof input.clip_path !== 'string') return reply({ error: 'Choose a line.' }, 400)
  const note = input.reviewer_note ?? ''
  if (typeof note !== 'string' || note.length > 500) return reply({ error: 'Review note must be at most 500 characters.' }, 400)
  const { data: item } = await client.from('voice_review_items').select('take_hash,audio_path,alternate_audio_path,on_screen_text,tts_text').eq('clip_path', input.clip_path).maybeSingle()
  if (!item) return reply({ error: 'Recording unavailable.' }, 404)
  if (item.take_hash !== input.take_hash) return reply({ error: 'The recording changed. Reload Voice Review.' }, 409)
  let path = input.legacy ? item.alternate_audio_path : item.audio_path
  let voiceScript = item.tts_text || item.on_screen_text
  if (input.take_id) {
    const { data: take } = await client.from('voice_review_takes').select('audio_path,text').eq('clip_path', input.clip_path).eq('id', input.take_id).maybeSingle()
    if (!take) return reply({ error: 'Take unavailable.' }, 404)
    path = take.audio_path
    voiceScript = take.text
  }
  if (!path) return reply({ error: 'Recording unavailable.' }, 404)
  const key = Deno.env.get('OPENAI_API_KEY')
  if (!key) return reply({ error: 'Configure OPENAI_API_KEY on the review server.' }, 503)
  const { data: blob } = await client.storage.from('voice-review').download(path)
  if (!blob) return reply({ error: 'Could not read the selected recording.' }, 404)
  if (blob.size > 12 * 1024 * 1024) return reply({ error: 'Recording exceeds 12 MB.' }, 413)
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  const format = path.toLowerCase().endsWith('.wav') ? 'wav' : 'mp3'
  const recording = { type: 'input_audio', input_audio: { data: btoa(binary), format } }
  const model = Deno.env.get('VOICE_REVIEW_AUDIO_MODEL') || 'gpt-audio-1.5'
  async function listen(instructions: string, context?: object): Promise<string> {
    const content: unknown[] = [{ type: 'text', text: instructions }]
    if (context) content.push({ type: 'text', text: JSON.stringify(context) })
    content.push(recording)
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(50000),
      body: JSON.stringify({ model, modalities: ['text'], messages: [{ role: 'user', content }] }),
    })
    if (!response.ok) throw new Error('GPT-Audio HTTP ' + response.status)
    const data = await response.json()
    const text = data.choices?.[0]?.message?.content
    if (typeof text !== 'string' || !text.trim() || data.choices[0].finish_reason !== 'stop') throw new Error('Incomplete audio assessment.')
    return text.trim()
  }
  try {
    const first = await listen(prompts.blind)
    const blind = JSON.parse(first.replace(/^`{3}(?:json)?\s*|\s*`{3}$/gi, '')).heard
    if (typeof blind !== 'string' || !blind.trim()) throw new Error('Invalid blind transcript')
    const guided = await listen(prompts.guided, { subtitle: item.on_screen_text, voice_script: voiceScript, blind_transcript: blind, reviewer_note: note.trim() })
    return reply({ blind, model, ...parseAssessment(guided, voiceScript, blind, item.on_screen_text) })
  } catch (error) {
    return reply({ error: error instanceof Error && error.message.startsWith('GPT-Audio HTTP') ? error.message : 'Could not finish both listening passes. Please retry.' }, 502)
  }
})
