import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { LineCard } from './VoiceReviewApp'
import type { VoiceItem, VoiceTake } from './voiceReview'

vi.mock('./voiceData', () => ({ demoMode: true, audioUrls: async (paths: string[]) => new Map(paths.map(p => [p, p])) }))
vi.mock('./PronunciationCheck', () => ({
  PronunciationCheck: ({ take, onUse }: { take?: VoiceTake; onUse: (text: string) => void }) =>
    <button onClick={() => onUse(take?.text || 'First suggestion')}>Apply {take?.id || 'original'}</button>,
}))
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('focuses the generation field on every transfer, even if a new take has unchanged text', async () => {
  const item: VoiceItem = { clip_path: 'line', group_key: 'abc', section: 'lesson', position: 1, speaker: 'Noa',
    voice_name: 'Noa', on_screen_text: 'B', tts_text: 'B', take_hash: 'one', audio_path: 'line.mp3', alternate_audio_path: null }
  const take: VoiceTake = { id: 'second', clip_path: 'line', voice_key: 'noa', text: 'בי', audio_path: 'second.mp3',
    characters: 2, status: 'new', creator_name: '', created_at: '2026-12-07', chosen_by_name: '', imported_at: null }
  const onMake = vi.fn().mockResolvedValue(take)
  const scroll = vi.fn()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  render(<LineCard item={item} takes={[take]} decision={undefined} onDecide={vi.fn()} onNext={() => null}
    people={{ speakers: new Map(), groups: new Map() }} showQuestline={false} audience="everyone"
    voice={{ approved: true, voice_key: 'noa', voice_name: 'Noa', fx: null }} keyInfo={null}
    onMakeTake={onMake} onTakeStatus={vi.fn()} onOpenKey={vi.fn()} />)
  const field = screen.getByRole('textbox', { name: /מה הדמות תגיד/ })
  field.scrollIntoView = scroll
  for (const [button, expected] of [['Apply second', 'בי'], ['Apply original', 'First suggestion'], ['Apply second', 'בי']]) {
    const apply = screen.getByRole('button', { name: button })
    apply.focus()
    fireEvent.click(apply)
    await waitFor(() => expect(field).toHaveFocus())
    expect(field).toHaveValue(expected)
    expect(scroll).toHaveBeenCalledWith({ block: 'center' })
    expect(screen.getByRole('status')).toHaveTextContent('Text ready')
  }
  expect(onMake).not.toHaveBeenCalled()
  fireEvent.click(within(field.closest('.vr-newtakes') as HTMLElement).getByRole('button', { name: 'עוד ניסיון' }))
  await waitFor(() => expect(onMake).toHaveBeenCalledWith(item, 'בי'))
})
