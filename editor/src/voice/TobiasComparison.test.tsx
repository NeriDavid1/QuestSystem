import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TobiasComparison } from './TobiasComparison'
import batch from './tobiasDec7.json'

vi.mock('../lib/supabase', () => ({
  hasSupabaseConfig: true,
  supabase: { storage: { from: () => ({ download: () => Promise.resolve({data: null, error: Error('offline')}) }) } },
}))
afterEach(cleanup)
it('keeps all reviewed originals discoverable and pairs the eight corrected recordings', () => {
  render(<TobiasComparison items={[]} onOpenLine={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', {name: 'English'}))
  const list = within(screen.getByRole('navigation'))
  expect(list.getAllByRole('button')).toHaveLength(25)
  fireEvent.click(screen.getByRole('button', {name: 'Corrected take (8)'}))
  expect(list.getAllByRole('button')).toHaveLength(8)
  expect(screen.getByRole('heading', {name: 'Original reviewed'})).toBeVisible()
  expect(screen.getByRole('heading', {name: 'Corrected take'})).toBeVisible()
  fireEvent.click(screen.getByRole('button', {name: 'Original kept (16)'}))
  expect(list.getAllByRole('button')).toHaveLength(16)
  expect(screen.queryByRole('heading', {name: 'Corrected take'})).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: 'Needs listening (1)'}))
  expect(list.getAllByRole('button')).toHaveLength(1)
  expect(screen.getByRole('heading', {name:'Dialogue_e_lesson_lower'})).toBeVisible()
  expect(new Set(batch.map(r => r.clip)).size).toBe(25)
  expect(batch.every(r => /^[0-9a-f]{64}$/.test(r.originalHash))).toBe(true)
  expect(batch.filter(r => /^[0-9a-f]{64}$/.test(r.wavHash))).toHaveLength(8)
})
