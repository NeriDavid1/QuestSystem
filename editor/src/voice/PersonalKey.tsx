import { createContext, useContext, useState, type ReactNode } from 'react'

const PersonalKey = createContext({ key: '', remembered: false, save: (_value: string, _remember: boolean) => {} })
export const usePersonalKey = () => useContext(PersonalKey)

export function PersonalKeyProvider({ account, children }: { account: string; children: ReactNode }) {
  const slot = 'questforge.voice.openai.' + location.pathname + '.' + account
  const [saved, setSaved] = useState(() => {
    let key = ''
    try { key = localStorage.getItem(slot) || '' } catch { /* Tab-only use is still available. */ }
    return { key, remembered: Boolean(key) }
  })
  function save(value: string, remember: boolean) {
    if (value && remember) {
      localStorage.setItem(slot, value)
      if (localStorage.getItem(slot) !== value) throw Error('Storage unavailable')
    } else if (saved.remembered || !value) {
      localStorage.removeItem(slot)
    }
    setSaved({ key: value, remembered: Boolean(value) && remember })
  }
  return <PersonalKey.Provider value={{ ...saved, save }}>{children}</PersonalKey.Provider>
}

export function PersonalKeyForm() {
  const personal = usePersonalKey()
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [removed, setRemoved] = useState(false)
  const value = draft.trim() || personal.key

  function update(next: string, remember: boolean) {
    try {
      personal.save(next, remember)
      setDraft('')
      setError('')
      setRemoved(!next)
    } catch {
      setError('לא ניתן לעדכן את האחסון בדפדפן · Browser storage could not be updated.')
    }
  }

  return <form onSubmit={event => { event.preventDefault(); if (value) update(value, true) }}>
    <h2>OpenAI · GPT-Audio</h2>
    <p>מפתח אישי לבדיקת הגייה · Personal key for pronunciation checks.</p>
    <p className="vr-key-state" role="status">
      {personal.key ? <>
        {personal.remembered ? 'שמור בדפדפן זה · Saved on this browser' : 'בלשונית זו בלבד · This tab only'} · <bdi>…{personal.key.slice(-4)}</bdi>
      </> : removed ? 'המפתח נמחק · Key removed' : 'אין מפתח שמור · No saved key'}
    </p>
    <label>{personal.key ? 'החלפת מפתח OpenAI · Replace OpenAI key' : 'OpenAI API key'}
      <input type="password" dir="ltr" autoComplete="off" spellCheck={false} value={draft} onChange={e => setDraft(e.target.value)} placeholder={personal.key ? '••••' + personal.key.slice(-4) : 'sk-…'} />
    </label>
    <div className="vr-foot">
      <button className="vr-button primary" disabled={!value}>שמירה בדפדפן זה · Save on this browser</button>
      {draft.trim() && <button type="button" className="vr-link" onClick={() => update(draft.trim(), false)}>רק ללשונית זו · Use for this tab</button>}
      {personal.key && <button className="vr-link" type="button" onClick={() => update('', false)}>מחיקה · Remove</button>}
    </div>
    {error && <small role="alert" className="vr-error">{error}</small>}
  </form>
}
