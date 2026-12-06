import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PersonalKeyForm, PersonalKeyProvider } from './PersonalKey'

function open(account = 'guide') {
  return render(<PersonalKeyProvider account={account}><PersonalKeyForm /></PersonalKeyProvider>)
}
function enter() { fireEvent.change(screen.getByLabelText('OpenAI API key'), { target: { value: 'fixture-only-1234' } }) }
function save() { fireEvent.click(screen.getByRole('button', { name: /Save on this browser/ })) }
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear() })

it('restores a saved key for the same account after a fresh mount and forgets it on removal', () => {
  open(); enter(); save(); cleanup()
  open('another-guide')
  expect(screen.getByRole('status')).toHaveTextContent('No saved key')
  cleanup(); open()
  expect(screen.getByRole('status')).toHaveTextContent('Saved on this browser')
  expect(screen.getByRole('status')).toHaveTextContent('…1234')
  expect(screen.getByLabelText(/Replace OpenAI key/)).toHaveValue('')
  fireEvent.click(screen.getByRole('button', { name: /Remove/ }))
  cleanup(); open()
  expect(screen.getByRole('status')).toHaveTextContent('No saved key')
})

it('keeps tab-only use temporary and can promote it without retyping', () => {
  open(); enter(); fireEvent.click(screen.getByRole('button', { name: /Use for this tab/ }))
  expect(screen.getByRole('status')).toHaveTextContent('This tab only')
  expect(localStorage.length).toBe(0)
  save(); cleanup(); open()
  expect(screen.getByRole('status')).toHaveTextContent('Saved on this browser')
})

it('reports a storage failure without claiming the key was saved', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('blocked') })
  open(); enter(); save()
  expect(screen.getByRole('alert')).toHaveTextContent('Browser storage could not be updated')
  expect(screen.getByRole('status')).toHaveTextContent('No saved key')
})
