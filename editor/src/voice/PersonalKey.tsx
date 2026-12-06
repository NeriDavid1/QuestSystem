import { createContext, useContext, useState, type ReactNode } from 'react'

const PersonalKey = createContext({ key: '', save: (_value: string, _remember: boolean) => {} })
export const usePersonalKey = () => useContext(PersonalKey)

export function PersonalKeyProvider({ account, children }: { account: string; children: ReactNode }) {
  const slot = 'questforge.voice.openai.' + location.pathname + '.' + account
  const [key, setKey] = useState(() => {
    try { return localStorage.getItem(slot) || '' } catch { return '' }
  })
  function save(value: string, remember: boolean) {
    if (value && remember) localStorage.setItem(slot, value)
    else localStorage.removeItem(slot)
    setKey(value)
  }
  return <PersonalKey.Provider value={{ key, save }}>{children}</PersonalKey.Provider>
}

export function PersonalKeyForm() {
  const personal = usePersonalKey()
  const [draft, setDraft] = useState('')
  const [remember, setRemember] = useState(false)
  const [status, setStatus] = useState('')
  function update(value: string) {
    try {
      personal.save(value, remember)
      setDraft('')
      setStatus(value ? 'נשמר · Saved' : 'נמחק · Removed')
    } catch { setStatus('Browser storage is unavailable · האחסון בדפדפן אינו זמין') }
  }
  return <form onSubmit={event => { event.preventDefault(); update(draft.trim()) }}>
    <h2>OpenAI · GPT-Audio</h2>
    <p>מפתח אישי לבדיקת הגייה. ההקלטה נשלחת ישירות ל־OpenAI. Personal key for pronunciation checks. Audio goes directly to OpenAI.</p>
    {personal.key && <small>מפתח פעיל · Active key · …{personal.key.slice(-4)}</small>}
    <label>OpenAI API key<input type="password" dir="ltr" autoComplete="off" spellCheck={false} value={draft} onChange={e => setDraft(e.target.value)} placeholder="sk-…" required /></label>
    <label><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> זכור בדפדפן הזה · Remember on this browser</label>
    <div className="vr-foot">
      <button className="vr-button primary" disabled={!draft.trim()}>שמירת מפתח OpenAI · Save</button>
      {personal.key && <button className="vr-link" type="button" onClick={() => update('')}>מחיקה · Remove</button>}
      <small role="status">{status}</small>
    </div>
  </form>
}
