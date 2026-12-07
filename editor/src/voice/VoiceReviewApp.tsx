import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { sampleMode } from './sampleMode'
import { WordSpliceEditor, useBlobUrl } from './WordSpliceEditor'
import { PersonalKeyProvider, PersonalKeyForm } from './PersonalKey'
import { TobiasComparison, tobiasComparisonUrl } from './TobiasComparison'
import { readFinal } from './finalRecording'
import { PronunciationCheck } from './PronunciationCheck'
import { supabase } from '../lib/supabase'
import { signIn, signOut, signUp } from '../lib/persistence'
import {
  audioUrls, demoMode, keyStatus, loadDecisions, loadItems, loadPeople, loadTakes, loadVoices, makeTake, pictureUrls,
  saveApiKey, saveDecision, setTakeStatus, type KeyStatus,
} from './voiceData'
import { AUDIENCE_HINT, AUDIENCE_TAG, audienceOf, boyLinesOf, type Audience } from './audience'
import {
  REJECT_REASONS,
  SOURCE_LABEL,
  buildDecision,
  chosenCount,
  faceOf,
  groupTitle,
  itemsOfGroup,
  matchesFilter,
  nextToReview,
  reasonLabel,
  sectionsOf,
  speakerKeyOf,
  speakerTitle,
  stateOf,
  summarizeGroups,
  takesOf,
  type Filter,
  type GroupMode,
  type ItemState,
  type People,
  type ReviewStatus,
  type VoiceDecision,
  type VoiceItem,
  type VoiceSetup,
  type VoiceTake,
} from './voiceReview'

const STATE_TEXT: Record<ItemState, string> = {
  toReview: 'לבדיקה',
  newTake: 'הקלטה חדשה',
  accepted: 'מאושר',
  rejected: 'לא טוב',
}

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'toReview', label: 'לבדיקה' },
  { id: 'rejected', label: 'לא טובים' },
  { id: 'accepted', label: 'מאושרים' },
  { id: 'all', label: 'הכל' },
]

const GROUP_KEY = 'voiceReview.group'
const MODE_KEY = 'voiceReview.mode'

const MODES: Array<{ id: GroupMode; label: string }> = [
  { id: 'questline', label: 'לפי קו משימות' },
  { id: 'character', label: 'לפי דמות' },
]

const AVATAR_COLORS = ['#6d5ff0', '#1fa892', '#d99a1e', '#d9535b', '#3b82c4', '#a855c7', '#4f9d4a', '#c2703d']

/** The character's picture, or a coloured circle with the first letter when there is none. */
function Avatar({ name, url, size = 36 }: { name: string; url?: string; size?: number }) {
  const [broken, setBroken] = useState(false)
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) }
  if (url && !broken) return <img className="vr-avatar" src={url} alt="" style={style} onError={() => setBroken(true)} />
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0
  const letter = [...name.replace(/^[^\p{L}]+/u, '')][0] ?? '?'
  return <span className="vr-avatar" aria-hidden style={{ ...style, background: AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length] }}>{letter.toUpperCase()}</span>
}

const EMPTY_PEOPLE: People = { speakers: new Map(), groups: new Map() }

function readStored(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

function writeStored(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* private window */ }
}

export function VoiceReviewApp() {
  const [authReady, setAuthReady] = useState(demoMode)
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    void client.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
      setAuthReady(true)
    })
    const { data } = client.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!authReady) return <main className="vr-center"><span className="vr-spinner" />טוען…</main>
  if (!demoMode && !user) return <SignIn />
  return <PersonalKeyProvider key={user?.id ?? 'local'} account={user?.id ?? 'local'}><Reviewer reviewerName={user?.email ?? 'Demo'} /></PersonalKeyProvider>
}

function SignIn() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (mode === 'signup') await signUp(email, password)
      else await signIn(email, password)
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : String(failure)
      setError(message === 'confirm_email'
        ? 'החשבון נוצר. אשרו את המייל שקיבלתם ואז היכנסו.'
        : mode === 'signin' ? 'המייל או הסיסמה לא נכונים.' : message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="vr-center">
      <form className="vr-card vr-signin" onSubmit={submit}>
        <div className="vr-logo">🎧</div>
        <h1>בדיקת הקלטות</h1>
        <p>מקשיבים לכל משפט של הדמויות, ומסמנים אם הוא טוב או צריך תיקון.</p>
        <label>מייל<input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
        <label>סיסמה<input type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required /></label>
        {error && <p className="vr-error">{error}</p>}
        <button className="vr-button primary" disabled={busy}>{busy ? 'רגע…' : mode === 'signin' ? 'כניסה' : 'יצירת חשבון'}</button>
        <button type="button" className="vr-link" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError('') }}>
          {mode === 'signin' ? 'אין לכם חשבון? יצירת חשבון' : 'כבר יש לכם חשבון? כניסה'}
        </button>
        <small>אותו חשבון כמו בעורך המשימות.</small>
      </form>
    </main>
  )
}

function Reviewer({ reviewerName }: { reviewerName: string }) {
  const [items, setItems] = useState<VoiceItem[] | null>(null)
  const [decisions, setDecisions] = useState<Map<string, VoiceDecision>>(new Map())
  const [loadError, setLoadError] = useState('')
  const [mode, setMode] = useState<GroupMode>(() => (readStored(MODE_KEY) === 'character' ? 'character' : 'questline'))
  const [group, setGroup] = useState<string>(() => readStored(`${GROUP_KEY}.${mode}`) ?? '')
  const [people, setPeople] = useState<People>(EMPTY_PEOPLE)
  const [faces, setFaces] = useState<Map<string, string>>(new Map())
  const [filter, setFilter] = useState<Filter>('toReview')
  const [selected, setSelected] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [showGroups, setShowGroups] = useState(false)
  const [takes, setTakes] = useState<VoiceTake[]>([])
  const [voices, setVoices] = useState<Map<string, VoiceSetup>>(new Map())
  const [keyInfo, setKeyInfo] = useState<KeyStatus | null>(null)
  const [showKey, setShowKey] = useState(false)

  const refreshTakes = useCallback(async () => setTakes(await loadTakes()), [])
  const refreshKey = useCallback(async () => {
    try { setKeyInfo(await keyStatus()) } catch { setKeyInfo(null) }
  }, [])

  const refreshDecisions = useCallback(async () => {
    const rows = await loadDecisions()
    setDecisions(new Map(rows.map((row) => [row.clip_path, row])))
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        if (supabase) await supabase.rpc('ensure_workspace_member', { p_display_name: null })
        const [loaded, who] = await Promise.all([loadItems(), loadPeople(), refreshDecisions()])
        setPeople(who)
        setItems(loaded)
        // Pictures, new takes and the key status are extras: the page works without them.
        void pictureUrls(who).then(setFaces).catch(() => undefined)
        void refreshTakes().catch(() => undefined)
        void loadVoices().then(setVoices).catch(() => undefined)
        void refreshKey()
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : String(error))
      }
    })()
    // Other guides review at the same time: pick up their decisions when the tab comes back.
    const onFocus = () => {
      void refreshDecisions().catch(() => undefined)
      void refreshTakes().catch(() => undefined)
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refreshDecisions, refreshTakes, refreshKey])

  const groups = useMemo(() => summarizeGroups(items ?? [], decisions, mode, people), [items, decisions, mode, people])
  const activeGroup = groups.some((g) => g.key === group) ? group : groups.find((g) => g.toReview > 0)?.key ?? groups[0]?.key ?? ''
  const groupItems = useMemo(() => itemsOfGroup(items ?? [], activeGroup, mode, people), [items, activeGroup, mode, people])
  const titleOf = (key: string) => (mode === 'character' ? speakerTitle(key, people) : groupTitle(key, people))
  const faceUrl = (speakerKey: string) => faces.get(speakerKey)
  const boyLines = useMemo(() => boyLinesOf(items ?? []), [items])
  const visible = useMemo(
    () => groupItems.filter((item) => matchesFilter(stateOf(item, decisions.get(item.clip_path)), filter) || item.clip_path === selected),
    [groupItems, decisions, filter, selected],
  )
  const current = groupItems.find((item) => item.clip_path === selected) ?? visible[0] ?? null
  const summary = groups.find((g) => g.key === activeGroup)

  const chooseGroup = (key: string) => {
    setGroup(key)
    writeStored(`${GROUP_KEY}.${mode}`, key)
    setSelected(null)
    setShowGroups(false)
  }

  const chooseMode = (next: GroupMode) => {
    if (next === mode) return
    setMode(next)
    writeStored(MODE_KEY, next)
    setGroup(readStored(`${GROUP_KEY}.${next}`) ?? '')
    setSelected(null)
  }

  const decide = useCallback(async (item: VoiceItem, status: ReviewStatus, change: { tags?: string[]; note?: string } = {}) => {
    const decision = buildDecision(item, status, decisions.get(item.clip_path), change, reviewerName, new Date())
    setDecisions((before) => new Map(before).set(item.clip_path, decision))
    setSaving(true)
    setSaveError('')
    try {
      await saveDecision(decision)
    } catch (error) {
      setSaveError(`לא נשמר: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSaving(false)
    }
  }, [decisions, reviewerName])

  const newTake = useCallback(async (item: VoiceItem, text: string) => {
    const { take, characters_left } = await makeTake(item, text, reviewerName)
    setTakes((before) => [...before, take])
    setKeyInfo((before) => (before ? { ...before, characters_left } : before))
    return take
  }, [reviewerName])

  const changeTake = useCallback(async (take: VoiceTake, status: VoiceTake['status']) => {
    await setTakeStatus(take, status, reviewerName)
    await refreshTakes()
  }, [reviewerName, refreshTakes])

  const goNext = useCallback(() => {
    const next = nextToReview(groupItems, decisions, current?.clip_path ?? null)
    if (next) setSelected(next.clip_path)
    return next
  }, [groupItems, decisions, current])

  if (loadError) {
    return <main className="vr-center"><div className="vr-card"><h1>משהו השתבש</h1><p className="vr-error">{loadError}</p>
      <button className="vr-button" onClick={() => window.location.reload()}>לנסות שוב</button></div></main>
  }
  if (!items) return <main className="vr-center"><span className="vr-spinner" />טוען את ההקלטות…</main>
  if (items.length === 0) {
    return <main className="vr-center"><div className="vr-card"><h1>אין עדיין הקלטות לבדיקה</h1>
      <p>ההקלטות מגיעות מ-Unity. מי שמכין אותן צריך להריץ את הסנכרון (scripts/voice_review_sync.py).</p></div></main>
  }

  if (!demoMode && new URLSearchParams(window.location.search).get('review') === 'tobias-25') {
    return <TobiasComparison items={items} onOpenLine={item => {
      const url = new URL(window.location.href)
      url.searchParams.delete('review')
      window.history.replaceState(null, '', url)
      setMode('character')
      setGroup(speakerKeyOf(item))
      setFilter('all')
      setSelected(item.clip_path)
    }} />
  }

  const waiting = chosenCount(takes)
  const totals = groups.reduce((sum, g) => ({ total: sum.total + g.total, done: sum.done + g.accepted + g.rejected }), { total: 0, done: 0 })

  return (
    <div className="vr-app">
      <header className="vr-top">
        <button className="vr-groups-toggle" onClick={() => setShowGroups(!showGroups)} aria-expanded={showGroups}>☰</button>
        <div className="vr-title"><span className="vr-logo small">🎧</span><div><strong>בדיקת הקלטות</strong>
          <small>{totals.done} מתוך {totals.total} נבדקו</small></div></div>
        <span className="vr-save-state" aria-live="polite">{saveError ? <span className="vr-error">{saveError}</span> : saving ? 'שומר…' : 'הכל נשמר ✓'}</span>
        <div className="vr-top-actions">
          {demoMode && <span className="vr-chip">{sampleMode ? 'בדיקה מקומית · Unity Cloud' : 'מצב הדגמה'}</span>}
          {waiting > 0 && <span className="vr-chip mint" title="ייכנסו למשחק בסנכרון הבא מ-Unity">{waiting} הקלטות חדשות מחכות ל-Unity</span>}
          <button className="vr-link vr-key-button" onClick={() => setShowKey(true)}>🔑 OpenAI{!sampleMode && ' / ElevenLabs'}</button>
          {!demoMode && <a className="vr-link" href={tobiasComparisonUrl}>השוואת 25 ההקלטות של טוביאס</a>}
          <a className="vr-link" href="./">לעורך המשימות</a>
          {!demoMode && <button className="vr-link" onClick={() => void signOut()}>יציאה</button>}
        </div>
      </header>

      <div className="vr-body">
        <nav className={`vr-groups${showGroups ? ' open' : ''}`} aria-label={mode === 'character' ? 'דמויות' : 'קווי משימות'}>
          <div className="vr-mode" role="radiogroup" aria-label="סידור הרשימה">
            {MODES.map((m) => (
              <button key={m.id} role="radio" aria-checked={mode === m.id} className={mode === m.id ? 'active' : ''}
                onClick={() => chooseMode(m.id)}>{m.label}</button>
            ))}
          </div>
          {groups.map((g) => {
            const face = faceOf(g.key, mode, people)
            const title = titleOf(g.key)
            return (
              <button key={g.key} className={g.key === activeGroup ? 'active' : ''} onClick={() => chooseGroup(g.key)}>
                <Avatar name={face ? speakerTitle(face, people) : title} url={faceUrl(face)} size={34} />
                <span className="vr-group-name" dir="auto">{title}</span>
                <span className="vr-group-count">{g.toReview > 0 ? `${g.toReview} לבדיקה` : '✓'}</span>
                <Progress accepted={g.accepted} rejected={g.rejected} total={g.total} />
              </button>
            )
          })}
        </nav>

        <section className="vr-list">
          <div className="vr-list-head">
            <div className="vr-list-title">
              <Avatar name={titleOf(activeGroup)} url={faceUrl(faceOf(activeGroup, mode, people))} size={44} />
              <h2 dir="auto">{titleOf(activeGroup)}</h2>
            </div>
            {summary && <Progress accepted={summary.accepted} rejected={summary.rejected} total={summary.total} />}
            <div className="vr-filters" role="tablist">
              {FILTERS.map((f) => {
                const count = groupItems.filter((item) => matchesFilter(stateOf(item, decisions.get(item.clip_path)), f.id)).length
                return <button key={f.id} role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'active' : ''}
                  onClick={() => setFilter(f.id)}>{f.label} <b>{count}</b></button>
              })}
            </div>
          </div>
          <div className="vr-rows">
            {visible.length === 0 && <p className="vr-empty">{filter === 'toReview' ? 'סיימתם את קו המשימות הזה! 🎉' : 'אין משפטים כאן.'}</p>}
            {sectionsOf(visible).map(({ section, items: rows }) => (
              <div key={section}>
                <p className="vr-section" dir="auto">{section}</p>
                {rows.map((item) => {
                  const state = stateOf(item, decisions.get(item.clip_path))
                  return (
                    <button key={item.clip_path} className={`vr-row ${state}${item.clip_path === current?.clip_path ? ' selected' : ''}`}
                      onClick={() => setSelected(item.clip_path)}>
                      <span className="vr-row-face">
                        <Avatar name={item.speaker} url={faceUrl(speakerKeyOf(item))} size={32} />
                        <span className={`vr-dot ${state}`} aria-label={STATE_TEXT[state]} />
                      </span>
                      <span className="vr-row-text">
                        <strong>{item.speaker}<LineTags item={item} audience={audienceOf(item, boyLines)} /><TakeTag takes={takesOf(takes, item.clip_path)} /></strong>
                        <span dir="auto">{item.on_screen_text}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </section>

        {current
          ? <LineCard key={JSON.stringify([current.clip_path, current.take_hash, current.tts_text])} item={current} decision={decisions.get(current.clip_path)} onDecide={decide} onNext={goNext}
              people={people} faceUrl={faceUrl(speakerKeyOf(current))} showQuestline={mode === 'character'}
              audience={audienceOf(current, boyLines)}
              takes={takesOf(takes, current.clip_path)} voice={voices.get(current.voice_key ?? '')} keyInfo={keyInfo}
              onMakeTake={newTake} onTakeStatus={changeTake} onOpenKey={() => setShowKey(true)} />
          : <section className="vr-detail vr-empty">בחרו משפט מהרשימה.</section>}
      </div>
      {showKey && <KeyDialog info={keyInfo} onClose={() => setShowKey(false)} onSaved={refreshKey} />}
    </div>
  )
}

/** A row's hint that a new take was made (or chosen) for the line. */
function TakeTag({ takes }: { takes: VoiceTake[] }) {
  if (takes.length === 0) return null
  return takes.some((take) => take.status === 'chosen')
    ? <span className="vr-tag mint">🔄 נבחרה הקלטה חדשה</span>
    : <span className="vr-tag">🔄 {takes.length} הקלטות חדשות</span>
}

/** Paste the ElevenLabs key once; it is kept encrypted on the server and shared by every guide. */
function KeyDialog({ info, onClose, onSaved }: { info: KeyStatus | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [provider, setProvider] = useState<'openai' | 'eleven'>('openai')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await saveApiKey(key)
      await onSaved()
      setKey('')
      setDone(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="vr-modal" role="dialog" aria-modal="true" aria-labelledby="vr-key-title" onClick={onClose}>
      <div className="vr-card vr-key" onClick={(event) => event.stopPropagation()}>
        <h1 id="vr-key-title">🔑 מפתחות API · API keys</h1>
        {!sampleMode && <div className="vr-compare" role="group" aria-label="API provider">
          <button aria-pressed={provider === 'openai'} onClick={() => setProvider('openai')}>OpenAI</button>
          <button aria-pressed={provider === 'eleven'} onClick={() => setProvider('eleven')}>ElevenLabs</button>
        </div>}
        {provider === 'openai' ? <PersonalKeyForm /> : <form onSubmit={save}>
        <h2>ElevenLabs</h2>
        <p>בעזרת המפתח אפשר ליצור הקלטה חדשה למשפט שלא טוב, בקול של הדמות. שומרים אותו פעם אחת, והוא משותף לכל המדריכים.</p>
        {info?.saved
          ? (
            <p className="vr-key-state ok">
              ✓ שמור מפתח שנגמר ב-<b dir="ltr">{info.hint.replace('…', '')}</b>
              {info.set_by && <> · נשמר על ידי <span dir="ltr">{info.set_by}</span></>}
              {info.characters_left !== null && <><br />נשארו בחשבון <b>{info.characters_left.toLocaleString('he-IL')}</b> תווים.</>}
            </p>
          )
          : <p className="vr-key-state">עוד לא נשמר מפתח.</p>}
        <label>{info?.saved ? 'החלפת המפתח' : 'הדביקו את המפתח'}
          <input type="password" dir="ltr" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk_…" autoComplete="off" required minLength={20} />
        </label>
        <small>המפתח נשמר מוצפן בשרת. אחרי השמירה אף אחד לא יכול לראות אותו שוב, רק את 4 התווים האחרונים.</small>
        {error && <p className="vr-error">{error}</p>}
        {done && <p className="vr-key-state ok">המפתח נשמר ✓</p>}
        <div className="vr-foot">
          <button className="vr-button primary" disabled={busy || key.trim().length < 20}>{busy ? 'שומר…' : 'שמירה'}</button>
        </div>
      </form>}
        <button type="button" className="vr-link" onClick={onClose}>סגירה · Close</button>
      </div>
    </div>
  )
}

/**
 * Make a new take of a line that was not good, in the character's own voice (nothing to choose), listen,
 * and keep the good one. The chosen take goes into the game on the next sync from Unity.
 */
function NewTakes({ item, takes, voice, keyInfo, onMake, onStatus, onOpenKey, text, onText, onUseSuggestion, applied, children }: {
  children?: React.ReactNode
  text: string
  onText: (value: string) => void
  onUseSuggestion: (text: string) => void
  applied: boolean
  item: VoiceItem
  takes: VoiceTake[]
  voice: VoiceSetup | undefined
  keyInfo: KeyStatus | null
  onMake: (item: VoiceItem, text: string) => Promise<VoiceTake>
  onStatus: (take: VoiceTake, status: VoiceTake['status']) => Promise<void>
  onOpenKey: () => void
}) {
  const original = item.tts_text || item.on_screen_text.replace(/\n/g, ' ').trim()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [urls, setUrls] = useState<Map<string, string>>(new Map())
  const [fresh, setFresh] = useState<string | null>(null)

  useEffect(() => {
    const paths = takes.map((take) => take.audio_path).filter((path) => !urls.has(path))
    if (paths.length) void audioUrls(paths).then((more) => setUrls((before) => new Map([...before, ...more]))).catch(() => undefined)
  }, [takes, urls])

  const ready = Boolean(voice?.approved) && (sampleMode || keyInfo?.saved !== false)
  const make = async () => {
    setBusy(true)
    setError('')
    try {
      const take = await onMake(item, text)
      setFresh(take.id)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }
  const change = (take: VoiceTake, status: VoiceTake['status']) => {
    setError('')
    void onStatus(take, status).catch((failure) => setError(failure instanceof Error ? failure.message : String(failure)))
  }

  return (
    <div className="vr-newtakes">
      <div className="vr-newtakes-head">
        <strong>🔄 הקלטה חדשה בקול של {item.speaker}</strong>
        <small>הקול נבחר לבד: <span dir="ltr">{voice?.voice_name || item.voice_name}</span></small>
      </div>
      {!sampleMode && !voice?.approved && <p className="vr-error">לדמות הזו עוד אין קול מאושר ב-Unity, אז אי אפשר ליצור לה הקלטה מכאן.</p>}
      {!sampleMode && keyInfo && !keyInfo.saved && (
        <p className="vr-hint">כדי ליצור הקלטה צריך קודם לשמור מפתח ElevenLabs. <button className="vr-link" onClick={onOpenKey}>לשמירת המפתח</button></p>
      )}
      <label className="vr-note">
        מה הדמות תגיד (אפשר לתקן: להוסיף ניקוד, או לכתוב מילה כמו שהיא נשמעת)
        <textarea dir="auto" rows={3} value={text} onChange={(e) => onText(e.target.value)} />
      </label>
      {applied && <small role="status">הטקסט מוכן לעריכה ולהקלטה · Text ready to edit and record.</small>}
      {text.trim() !== original && <button className="vr-link vr-reset" onClick={() => onText(original)}>חזרה לטקסט המקורי</button>}
      {sampleMode && <p className="vr-hint">דיבוב חדש יישמר כאן להשוואה · New takes are saved locally for comparison.</p>}
      {voice?.fx && <p className="vr-brief">במשחק מוסיפים לקול של הדמות הזו אפקט (הד או מהירות). כאן שומעים את ההקלטה בלי האפקט.</p>}
      <div className="vr-foot">
        <button className="vr-button primary" onClick={() => void make()} disabled={!ready || busy || !text.trim() || (sampleMode && text.length > 1000)}>
          {busy ? 'יוצר הקלטה…' : takes.length ? 'עוד ניסיון' : 'צרו הקלטה חדשה'}
        </button>
        <small>{text.trim().length} תווים{keyInfo?.characters_left != null && ` · נשארו ${keyInfo.characters_left.toLocaleString('he-IL')}`}</small>
      </div>
      {error && <p className="vr-error">{error}</p>}

      {takes.map((take, index) => {
        const chosen = take.status === 'chosen'
        return (
          <div key={take.id} className={`vr-take${chosen ? ' chosen' : ''}`}>
            <div className="vr-take-head">
              <b>ניסיון {takes.length - index}</b>
              <small dir="ltr">{new Date(take.created_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</small>
              <small dir="ltr">{take.creator_name}</small>
            </div>
            {take.text !== original && <p className="vr-tts" dir="auto">{take.text}</p>}
            <audio src={urls.get(take.audio_path)} controls preload="auto" autoPlay={take.id === fresh} />
            {!sampleMode && <PronunciationCheck item={item} take={take} url={urls.get(take.audio_path)} onUse={onUseSuggestion} />}
            <div className="vr-take-actions">
              {sampleMode ? <small>דיבוב מקומי · Local take</small> : chosen
                ? (
                  <>
                    <span className="vr-take-chosen">✔ נבחרה. תיכנס למשחק בסנכרון הבא מ-Unity</span>
                    <button className="vr-link" onClick={() => change(take, 'new')}>ביטול הבחירה</button>
                  </>
                )
                : (
                  <>
                    <button className="vr-button accept" onClick={() => change(take, 'chosen')}>✔ זו טובה, להכניס למשחק</button>
                    <button className="vr-link" onClick={() => change(take, 'discarded')}>למחוק</button>
                  </>
                )}
            </div>
          </div>
        )
      })}
      {children}
    </div>
  )
}

/** Small labels: lines that are not a plain dialogue node, and who the line talks to (a boy or a girl). */
function LineTags({ item, audience }: { item: VoiceItem; audience: Audience }) {
  const source = item.source ? SOURCE_LABEL[item.source] : undefined
  if (!source && audience === 'everyone') return null
  return (
    <>
      {source && <span className="vr-tag">{source}</span>}
      {audience !== 'everyone' && <span className={`vr-tag ${audience}`}>{AUDIENCE_TAG[audience]}</span>}
    </>
  )
}

function Progress({ accepted, rejected, total }: { accepted: number; rejected: number; total: number }) {
  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`
  return (
    <span className="vr-progress" role="img" aria-label={`${accepted} מאושרים, ${rejected} לא טובים, מתוך ${total}`}>
      <i className="accepted" style={{ width: pct(accepted) }} /><i className="rejected" style={{ width: pct(rejected) }} />
    </span>
  )
}

export function LineCard({ item, decision, onDecide, onNext, people, faceUrl, showQuestline, audience, takes, voice, keyInfo, onMakeTake, onTakeStatus, onOpenKey }: {
  item: VoiceItem
  decision: VoiceDecision | undefined
  onDecide: (item: VoiceItem, status: ReviewStatus, change?: { tags?: string[]; note?: string }) => Promise<void>
  onNext: () => VoiceItem | null
  people: People
  faceUrl?: string
  showQuestline: boolean
  audience: Audience
  takes: VoiceTake[]
  voice: VoiceSetup | undefined
  keyInfo: KeyStatus | null
  onMakeTake: (item: VoiceItem, text: string) => Promise<VoiceTake>
  onTakeStatus: (take: VoiceTake, status: VoiceTake['status']) => Promise<void>
  onOpenKey: () => void
}) {
  const [draft, setDraft] = useState<string | undefined>()
  const character = people.speakers.get(speakerKeyOf(item))
  const state = stateOf(item, decision)
  const onThisTake = decision?.take_hash === item.take_hash
  const [urls, setUrls] = useState<Map<string, string>>(new Map())
  const supportsFinal = sampleMode || !demoMode
  const [final, setFinal] = useState<Blob | null>(null)
  const [finalState, setFinalState] = useState<'loading' | 'ready' | 'error'>(supportsFinal ? 'loading' : 'ready')
  const [source, setSource] = useState<'final' | 'game' | 'legacy'>('final')
  const finalUrl = useBlobUrl(final)
  const useLegacy = source === 'legacy'
  useEffect(() => {
    if (!supportsFinal) return
    let active = true
    readFinal(item).then(recording => {
      if (active) { setFinal(recording); setFinalState('ready') }
    }).catch(() => { if (active) setFinalState('error') })
    return () => { active = false }
  }, [item.clip_path, supportsFinal])
  const useFinal = (blob: Blob) => {
    setFinal(blob)
    setSource('final')
    setAudioError('')
  }
  const [playing, setPlaying] = useState(false)
  const [audioError, setAudioError] = useState('')
  const [note, setNote] = useState(onThisTake ? decision?.note ?? '' : '')
  const [tags, setTags] = useState<string[]>(onThisTake ? decision?.tags ?? [] : [])
  const audio = useRef<HTMLAudioElement>(null)
  const noteBox = useRef<HTMLTextAreaElement>(null)
  const detail = useRef<HTMLElement>(null)
  const [applied, setApplied] = useState(false)
  const useSuggestion = (text: string) => {
    setDraft(text)
    setApplied(true)
    requestAnimationFrame(() => {
      const field = detail.current?.querySelector<HTMLTextAreaElement>('.vr-newtakes textarea')
      field?.focus({ preventScroll: true })
      field?.scrollIntoView({ block: 'center' })
    })
  }

  useEffect(() => {
    const paths = [item.audio_path, item.alternate_audio_path].filter((p): p is string => Boolean(p))
    void audioUrls(paths).then(setUrls).catch((error) => setAudioError(error instanceof Error ? error.message : String(error)))
  }, [item])

  const gameSrc = urls.get(useLegacy && item.alternate_audio_path ? item.alternate_audio_path : item.audio_path)
  const src = source === 'final' && final ? finalUrl || undefined
    : source === 'final' && finalState === 'loading' ? undefined : gameSrc

  // A new line starts playing by itself, so the guide only has to listen and decide.
  useEffect(() => {
    if (src && audio.current && !useLegacy) void audio.current.play().catch(() => undefined)
  }, [src, useLegacy])

  const toggle = useCallback(() => {
    const player = audio.current
    if (!player) return
    if (player.paused) { if (player.ended) player.currentTime = 0; void player.play().catch(() => undefined) } else player.pause()
  }, [])

  const accept = useCallback(async () => {
    await onDecide(item, 'accepted', { note })
    onNext()
  }, [item, note, onDecide, onNext])

  const reject = useCallback(async () => {
    await onDecide(item, 'rejected', { tags, note })
    noteBox.current?.focus()
  }, [item, tags, note, onDecide])

  const undo = useCallback(() => onDecide(item, 'pending', { tags: [], note }), [item, note, onDecide])

  const toggleTag = (tag: string) => {
    const next = tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag]
    setTags(next)
    void onDecide(item, 'rejected', { tags: next, note })
  }

  const saveNote = () => {
    if (onThisTake && decision && note !== decision.note) void onDecide(item, decision.status, { tags, note })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.ctrlKey || event.metaKey || event.altKey || target.closest('input, textarea, select') || (event.code === 'Space' && target.closest('button, audio'))) return
      // event.code is the physical key, so the shortcuts also work on a Hebrew keyboard layout.
      if (event.code === 'Space') { event.preventDefault(); toggle() }
      else if (event.code === 'KeyA') void accept()
      else if (event.code === 'KeyR') { event.preventDefault(); void reject() }
      else if (event.code === 'KeyN') onNext()
      else if (event.code === 'KeyU') void undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle, accept, reject, undo, onNext])

  const showReasons = state === 'rejected'
  return (
    <section className="vr-detail" ref={detail}>
      <div className="vr-card vr-line">
        <div className="vr-line-head">
          <Avatar name={item.speaker} url={faceUrl} size={72} />
          <div className="vr-who">
            <strong className="vr-speaker">{item.speaker}</strong>
            {character && character.display_name !== item.speaker && <small dir="auto">{character.display_name}</small>}
            <small dir="ltr">{item.voice_name}</small>
            <span className="vr-who-tags">
              <LineTags item={item} audience={audience} />
              {showQuestline && <span className="vr-tag" dir="auto">{groupTitle(item.group_key, people)}</span>}
            </span>
          </div>
          <span className={`vr-badge ${state}`}>{STATE_TEXT[state]}</span>
        </div>
        {character?.brief && <p className="vr-brief" dir="ltr">{character.brief}</p>}
        {audience !== 'everyone' && <p className={`vr-audience ${audience}`}>{AUDIENCE_HINT[audience]}</p>}
        {state === 'newTake' && (
          <p className="vr-hint">
            יש הקלטה חדשה למשפט הזה מאז הבדיקה הקודמת. הקשיבו שוב.
            {decision?.status === 'rejected' && (
              <>
                <br />
                <b>בפעם הקודמת סומן "לא טוב"</b>
                {decision.tags.length > 0 && ` · ${decision.tags.map(reasonLabel).join(' · ')}`}
                {decision.note && <> · <span dir="auto">{decision.note}</span></>}
                {' '}— בדקו אם זה תוקן.
              </>
            )}
          </p>
        )}
        <p className="vr-script" dir="auto">{item.on_screen_text}</p>
        {item.tts_text && item.tts_text !== item.on_screen_text.replace(/\n/g, ' ').trim() && (
          <p className="vr-tts"><span>מה שנשלח להקלטה:</span> <span dir="auto">{item.tts_text}</span></p>
        )}

        <div className="vr-player">
          <button className="vr-play" onClick={toggle} aria-label={playing ? 'עצירה' : 'ניגון'} disabled={!src}>{playing ? '❚❚' : '▶'}</button>
          <audio ref={audio} src={src} controls preload="auto"
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
            onError={() => src && setAudioError('לא הצלחנו לנגן את ההקלטה.')} />
        </div>
        {audioError && <p className="vr-error">{audioError}</p>}
        {finalState === 'error' && <p className="vr-error" role="alert">טעינת הגרסה השמורה נכשלה. מוצגת הקלטת המשחק. אפשר לרענן ולנסות שוב.</p>}
        {(final || item.alternate_audio_path) && (
          <div className="vr-compare" role="group" aria-label="איזו הקלטה">
            {final && <button className={source === 'final' ? 'active' : ''} onClick={() => setSource('final')} aria-pressed={source === 'final'}>גרסה סופית · Saved final</button>}
            <button className={!useLegacy && !(final && source === 'final') ? 'active' : ''} onClick={() => setSource('game')} aria-pressed={!useLegacy && !(final && source === 'final')}>הקלטת המשחק · Game recording</button>
            {item.alternate_audio_path && <button className={useLegacy ? 'active' : ''} onClick={() => setSource('legacy')} aria-pressed={useLegacy}>הקלטה ישנה</button>}
          </div>
        )}

        <PronunciationCheck key={source === 'final' && final ? finalUrl : String(useLegacy)} item={item} legacy={useLegacy}
          finalUrl={source === 'final' && final ? finalUrl : undefined} url={src} onUse={useSuggestion} />
        <div className="vr-decide">
          <button className={`vr-button accept${state === 'accepted' ? ' on' : ''}`} onClick={() => void accept()}>✔ טוב <kbd>A</kbd></button>
          <button className={`vr-button reject${state === 'rejected' ? ' on' : ''}`} onClick={() => void reject()}>✘ לא טוב <kbd>R</kbd></button>
        </div>

        {showReasons && (
          <div className="vr-reasons">
            <p>מה לא טוב? (אפשר לבחור כמה)</p>
            <div className="vr-tags">
              {REJECT_REASONS.map((reason) => (
                <button key={reason.tag} className={tags.includes(reason.tag) ? 'on' : ''} aria-pressed={tags.includes(reason.tag)}
                  onClick={() => toggleTag(reason.tag)}>{reason.label}</button>
              ))}
            </div>
          </div>
        )}
        <label className="vr-note">
          {showReasons ? 'איזו מילה לא טובה, ואיך היא צריכה להישמע?' : 'הערה (לא חובה)'}
          <textarea ref={noteBox} dir="auto" rows={3} value={note} onChange={(e) => setNote(e.target.value)} onBlur={saveNote}
            placeholder={showReasons ? 'למשל: "להיבחן" ולא "לאבחן"' : ''} />
        </label>

        {(draft !== undefined || state === 'rejected' || takes.length > 0 || final) && (
          <NewTakes item={item} text={draft ?? takes[0]?.text ?? (item.tts_text || item.on_screen_text)} onText={text => { setDraft(text); setApplied(false) }} onUseSuggestion={useSuggestion} applied={applied} takes={takes} voice={voice} keyInfo={keyInfo} onMake={onMakeTake} onStatus={onTakeStatus} onOpenKey={onOpenKey}>
            {supportsFinal && <WordSpliceEditor item={item} takes={takes} final={final} canSave={finalState === 'ready'} onSaved={useFinal} />}
          </NewTakes>
        )}

        <div className="vr-foot">
          <button className="vr-button" onClick={() => onNext()}>למשפט הבא <kbd>N</kbd></button>
          {decision && decision.status !== 'pending' && onThisTake && (
            <>
              <button className="vr-link" onClick={() => void undo()}>ביטול הסימון <kbd>U</kbd></button>
              <small>{decision.reviewer_name ? `סומן על ידי ${decision.reviewer_name}` : ''}</small>
            </>
          )}
        </div>
        {decision && decision.status !== 'pending' && decision.tags.length > 0 && !showReasons && onThisTake && (
          <p className="vr-hint">{decision.tags.map(reasonLabel).join(' · ')}</p>
        )}
      </div>
      <p className="vr-keys">קיצורים: רווח = ניגון · A = טוב · R = לא טוב · N = הבא · U = ביטול</p>
    </section>
  )
}
