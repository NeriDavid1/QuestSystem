import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { WordRecheck } from './WordRecheck'
import { loadRecording, recheckWord } from './wordExcerptReview'

vi.mock('./wordExcerptReview', async original => ({
  ...await original<typeof import('./wordExcerptReview')>(), loadRecording: vi.fn(), recheckWord: vi.fn(),
}))
vi.mock('./WordSpliceEditor', () => ({useBlobUrl: () => 'blob:preview'}))
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('allows any word without a prior warning, previews locally, and only sends on explicit check', async () => {
  vi.mocked(loadRecording).mockResolvedValue({ duration: 5, sampleRate: 1000, length: 5000, numberOfChannels: 1,
    getChannelData: () => new Float32Array(5000), copyFromChannel: vi.fn(), copyToChannel: vi.fn() })
  vi.mocked(recheckWord).mockResolvedValue({status:'review',heard:'noodles',blind:'noodle',explanation:'Listen again.',tts:'',disagreement:true})
  const use = vi.fn()
  render(<WordRecheck url="/take-2.wav" script="N noodles" subtitle="N noodles" lang="en" apiKey="fixture" note="" onUse={use}/>)
  fireEvent.click(screen.getByRole('button',{name:'Recheck a word'}))
  fireEvent.click(screen.getByRole('button',{name:'noodles'}))
  const run = await screen.findByRole('button',{name:'Check selected word'})
  expect(loadRecording).toHaveBeenCalledWith('/take-2.wav',expect.any(AbortSignal))
  expect(recheckWord).not.toHaveBeenCalled()
  fireEvent.click(run)
  expect(await screen.findByText('noodle')).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'N'}))
  await waitFor(() => expect(screen.queryByText('noodle')).toBeNull())
  expect(recheckWord).toHaveBeenCalledTimes(1)
  expect(use).not.toHaveBeenCalled()
})
