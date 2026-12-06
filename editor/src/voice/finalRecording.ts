import { supabase } from '../lib/supabase'
import { releasedNoa } from './releasedRecording'
import { sampleMode } from './sampleMode'
import type { VoiceItem } from './voiceReview'

async function locationFor(clip: string) {
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(clip))
  const id = Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
  return 'finals/'+id
}

export async function readFinal(item: VoiceItem): Promise<Blob | null> {
  if (sampleMode) {
    const r = await fetch('/voice-samples/final?clip='+encodeURIComponent(item.clip_path),{cache:'no-store'})
    if (r.status===404) return null
    if (!r.ok) throw Error('Could not load the final recording.')
    return r.blob()
  }
  if (!supabase) return null
  const folder = await locationFor(item.clip_path)
  const bucket = supabase.storage.from('voice-review')
  const list = await bucket.list(folder,{search:'selected.wav'})
  if (list.error) throw list.error
  if (!list.data.some(entry=>entry.name==='selected.wav')) {
    if (item.clip_path !== releasedNoa.clip_path || item.audio_path === releasedNoa.audio_path) return null
    const published = await fetch(releasedNoa.audio_path)
    if (!published.ok) throw Error('Could not load the published final.')
    return published.blob()
  }
  const {data,error} = await bucket.download(folder+'/selected.wav')
  if (error) throw error
  return data
}
export async function writeFinal(item: VoiceItem, blob: Blob) {
  if (sampleMode) {
    const query = new URLSearchParams({clip:item.clip_path, hash:item.take_hash})
    const r = await fetch('/voice-samples/final?'+query,{method:'PUT',headers:{'Content-Type':'audio/wav'},body:blob})
    if (!r.ok) throw Error('Could not save the final recording (HTTP '+r.status+').')
    return
  }
  if (!supabase) throw Error('Sign in to save.')
  const {error} = await supabase.storage.from('voice-review').upload((await locationFor(item.clip_path))+'/selected.wav',blob,{contentType:'audio/wav',cacheControl:'0',upsert:true})
  if (error) throw error
}
