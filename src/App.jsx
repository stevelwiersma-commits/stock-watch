import { useCallback, useEffect, useRef, useState } from 'react'
import { explainStock, getBriefing, getQuotes, searchSymbols } from './api.js'
import { trackVisit } from './track.js'
import AuthScreen from './AuthScreen.jsx'
import { getSession, signOut } from './auth.js'

const LEGACY_KEY = 'watchlist-v1' // before accounts: one list per browser
const storageKey = (user) => `watchlist-v1:${String(user).toLowerCase()}`
const REFRESH_MS = 60_000
const MAX_SYMBOLS = 25 // The Worker accepts at most 25 per request.
const MAX_BRIEFING = 10 // A briefing covers up to 10 companies.

// Starter companies so the page isn't empty. Remove or replace them freely.
const STARTER = [
  { symbol: 'AAPL', name: 'Apple Inc' },
  { symbol: 'MSFT', name: 'Microsoft Corp' },
  { symbol: 'AMZN', name: 'Amazon.com Inc' },
]

function loadList(user) {
  try {
    // Each account has its own list. An older shared list is picked up once, if there is one.
    const saved = JSON.parse(localStorage.getItem(storageKey(user)) ?? localStorage.getItem(LEGACY_KEY))
    if (Array.isArray(saved)) {
      return saved
        .filter((item) => item && typeof item.symbol === 'string' && /^[A-Z0-9.-]{1,10}$/.test(item.symbol))
        .map((item) => ({ symbol: item.symbol, name: typeof item.name === 'string' ? item.name.slice(0, 100) : '' }))
        .slice(0, MAX_SYMBOLS)
    }
  } catch {
    // Storage unavailable or corrupted: fall back to the starter list.
  }
  return STARTER
}

const money = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const signed = (n, suffix = '') => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(2)}${suffix}`

function AddCompany({ list, onAdd }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [message, setMessage] = useState('')

  // Look up matches shortly after the person stops typing.
  useEffect(() => {
    const text = query.trim()
    if (!text) {
      setResults([])
      setMessage('')
      return
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const found = await searchSymbols(text)
        if (cancelled) return
        setResults(found)
        setMessage(found.length ? '' : 'No matching companies found.')
      } catch (err) {
        if (!cancelled) setMessage(`Search failed: ${err.message}`)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query])

  function add(item) {
    if (list.some((s) => s.symbol === item.symbol)) {
      setMessage(`${item.symbol} is already on your list.`)
      return
    }
    if (list.length >= MAX_SYMBOLS) {
      setMessage(`The list is limited to ${MAX_SYMBOLS} companies.`)
      return
    }
    onAdd({ symbol: item.symbol, name: item.description })
    setQuery('')
    setResults([])
    setMessage('')
  }

  return (
    <form
      className="add"
      onSubmit={(e) => {
        e.preventDefault()
        if (results[0]) add(results[0])
      }}
    >
      <label htmlFor="company-search">Add a company</label>
      <div className="add-row">
        <input
          id="company-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name or ticker, for example Nvidia or NVDA"
          autoComplete="off"
        />
        <button type="submit" disabled={!results.length}>Add top match</button>
      </div>
      <p className="hint" role="status">{message}</p>
      {results.length > 0 && (
        <ul className="results" aria-label="Search results">
          {results.map((r) => (
            <li key={r.symbol}>
              <button type="button" onClick={() => add(r)}>
                <span className="sym">{r.symbol}</span> {r.description}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}

function ExplainPanel({ symbol, name, onClose }) {
  const [state, setState] = useState({ status: 'loading' })
  const headingRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })
    explainStock(symbol)
      .then((data) => {
        if (!cancelled) setState({ status: 'done', data })
      })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', message: err.message })
      })
    return () => {
      cancelled = true
    }
  }, [symbol])

  // Move focus to the panel so keyboard and screen reader users land on it.
  useEffect(() => {
    headingRef.current?.focus()
    headingRef.current?.scrollIntoView({ block: 'nearest' })
  }, [symbol])

  return (
    <section className="explain" aria-labelledby="explain-title">
      <div className="explain-head">
        <h2 id="explain-title" ref={headingRef} tabIndex={-1}>
          {symbol}
          {name ? `, ${name}` : ''}
        </h2>
        <button type="button" className="remove" onClick={onClose}>Close</button>
      </div>

      {state.status === 'loading' && (
        <p className="muted" role="status">Reading the latest news and price data...</p>
      )}
      {state.status === 'error' && (
        <p className="error" role="alert">{state.message}</p>
      )}
      {state.status === 'done' && (
        <>
          <p className="explain-text">{state.data.summary}</p>

          {state.data.sources.length > 0 && (
            <>
              <h3>News used</h3>
              <ul className="sources">
                {state.data.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer">{s.headline}</a>
                    <span className="muted"> {s.source}, {s.date}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className="muted small">
            Written by AI from the price data and the headlines listed above, generated{' '}
            {new Date(state.data.generatedAt).toLocaleTimeString()}. It can be wrong, and it is not
            financial advice.
          </p>
        </>
      )}
    </section>
  )
}

function BriefingPanel({ symbols }) {
  const [state, setState] = useState({ status: 'idle' })
  const headingRef = useRef(null)
  const tooMany = symbols.length > MAX_BRIEFING

  // The saved briefing no longer matches once the list changes, so clear it.
  const key = symbols.join(',')
  useEffect(() => {
    setState({ status: 'idle' })
  }, [key])

  async function generate() {
    setState({ status: 'loading' })
    try {
      const data = await getBriefing(symbols)
      setState({ status: 'done', data })
      headingRef.current?.focus()
    } catch (err) {
      setState({ status: 'error', message: err.message })
    }
  }

  // Group the news links by company so they are easy to scan.
  const bySymbol = {}
  if (state.status === 'done') {
    for (const s of state.data.sources) (bySymbol[s.symbol] ||= []).push(s)
  }

  return (
    <section className="explain briefing" aria-labelledby="briefing-title">
      <div className="explain-head">
        <h2 id="briefing-title" ref={headingRef} tabIndex={-1}>Daily briefing</h2>
        <button
          type="button"
          onClick={generate}
          disabled={state.status === 'loading' || symbols.length === 0 || tooMany}
        >
          {state.status === 'done' ? 'Write a new one' : 'Write my briefing'}
        </button>
      </div>

      {state.status === 'idle' && (
        <p className="muted">
          {symbols.length === 0
            ? 'Add a company to your list to get a briefing.'
            : tooMany
              ? `A briefing covers up to ${MAX_BRIEFING} companies. Remove some from your list to use it.`
              : `A short AI summary of how your ${symbols.length} companies are doing and what is in the news.`}
        </p>
      )}
      {state.status === 'loading' && (
        <p className="muted" role="status">Reading prices and headlines for your list...</p>
      )}
      {state.status === 'error' && (
        <p className="error" role="alert">{state.message}</p>
      )}
      {state.status === 'done' && (
        <>
          <p className="explain-text">{state.data.summary}</p>

          {Object.keys(bySymbol).length > 0 && (
            <>
              <h3>News used</h3>
              <ul className="sources">
                {Object.entries(bySymbol).map(([sym, items]) => (
                  <li key={sym}>
                    <span className="sym">{sym}</span>
                    <ul>
                      {items.map((s) => (
                        <li key={s.url}>
                          <a href={s.url} target="_blank" rel="noopener noreferrer">{s.headline}</a>
                          <span className="muted"> {s.source}, {s.date}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className="muted small">
            Written by AI from the price data and the headlines listed above, generated{' '}
            {new Date(state.data.generatedAt).toLocaleTimeString()}. A briefing is reused for up to an
            hour. It can be wrong, and it is not financial advice.
          </p>
        </>
      )}
    </section>
  )
}

function Watchlist({ user, onSignOut }) {
  const [list, setList] = useState(() => loadList(user))
  const [quotes, setQuotes] = useState({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [updated, setUpdated] = useState(null)
  const [explaining, setExplaining] = useState(null) // { symbol, name } or null

  // Save the list in this browser whenever it changes.
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(user), JSON.stringify(list))
    } catch {
      // Ignore: the list just won't persist.
    }
  }, [list, user])

  const symbolKey = list.map((s) => s.symbol).join(',')

  const refresh = useCallback(async () => {
    if (!symbolKey) {
      setQuotes({})
      return
    }
    setLoading(true)
    try {
      setQuotes(await getQuotes(symbolKey.split(',')))
      setUpdated(new Date())
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [symbolKey])

  // Load now, then refresh every minute while the tab is visible.
  useEffect(() => {
    refresh()
    const id = setInterval(() => {
      if (!document.hidden) refresh()
    }, REFRESH_MS)
    return () => clearInterval(id)
  }, [refresh])

  const remove = (symbol) => {
    setList((l) => l.filter((s) => s.symbol !== symbol))
    setExplaining((current) => (current?.symbol === symbol ? null : current))
  }

  return (
    <div className="page">
      <header className="top">
        <h1>Watchlist</h1>
        <div className="status">
          <p>
            {error
              ? 'Could not update'
              : updated
                ? `Updated ${updated.toLocaleTimeString()}`
                : 'Loading prices'}
          </p>
          <button type="button" onClick={refresh} disabled={loading}>
            {loading ? 'Refreshing' : 'Refresh'}
          </button>
          <button type="button" className="secondary" onClick={onSignOut}>
            Sign out {user}
          </button>
        </div>
      </header>

      {error && (
        <p className="error" role="alert">
          {error}. The prices below may be out of date.
        </p>
      )}

      <AddCompany list={list} onAdd={(item) => setList((l) => [...l, item])} />

      <BriefingPanel symbols={list.map((s) => s.symbol)} />

      {list.length === 0 ? (
        <p className="empty">Your list is empty. Search above to add a company.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col" className="num">Price</th>
                <th scope="col" className="num">Change today</th>
                <th scope="col" className="num wide-only">Day range</th>
                <th scope="col" className="num wide-only">Previous close</th>
                <th scope="col"><span className="visually-hidden">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {list.map(({ symbol, name }) => {
                const q = quotes[symbol]
                const hasData = q && q.c > 0
                const direction = hasData ? (q.d > 0 ? 'up' : q.d < 0 ? 'down' : 'flat') : 'flat'
                return (
                  <tr key={symbol}>
                    <th scope="row">
                      <span className="sym">{symbol}</span>
                      {name && <span className="name">{name}</span>}
                    </th>
                    {hasData ? (
                      <>
                        <td className="num price">{money(q.c)}</td>
                        <td className={`num ${direction}`}>
                          {signed(q.d)} ({signed(q.dp, '%')})
                        </td>
                        <td className="num wide-only">{money(q.l)} to {money(q.h)}</td>
                        <td className="num wide-only">{money(q.pc)}</td>
                      </>
                    ) : (
                      <td className="num muted" colSpan={4}>
                        {q ? 'No data for this symbol' : '...'}
                      </td>
                    )}
                    <td className="num">
                      <div className="row-actions">
                        <button
                          type="button"
                          className="explain-btn"
                          onClick={() => setExplaining({ symbol, name })}
                          aria-label={`Explain ${symbol}`}
                        >
                          Explain
                        </button>
                        <button
                          type="button"
                          className="remove"
                          onClick={() => remove(symbol)}
                          aria-label={`Remove ${symbol}`}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {explaining && (
        <ExplainPanel
          symbol={explaining.symbol}
          name={explaining.name}
          onClose={() => setExplaining(null)}
        />
      )}

      <footer>
        <p>
          Prices come from Finnhub and may be delayed or out of date, especially outside market hours.
          This site is a learning project and nothing on it is financial advice. Visits are counted
          anonymously, with no cookies and no IP addresses stored. Accounts keep a username and a
          salted password hash, and sign-in attempts are logged, never passwords. Your watchlist is
          saved only in your own browser.
        </p>
      </footer>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(getSession)
  const [notice, setNotice] = useState('')

  // Count the visit once, whether or not the person is signed in.
  useEffect(() => {
    trackVisit('stock-watch')
  }, [])

  // api.js raises this when the server says the session is no longer valid.
  useEffect(() => {
    const onExpired = () => {
      setSession(null)
      setNotice('Your session ended. Please sign in again.')
    }
    window.addEventListener('session-expired', onExpired)
    return () => window.removeEventListener('session-expired', onExpired)
  }, [])

  if (!session) {
    return (
      <AuthScreen
        notice={notice}
        onSignedIn={(s) => {
          setNotice('')
          setSession(s)
        }}
      />
    )
  }

  return (
    <Watchlist
      user={session.username}
      onSignOut={() => {
        signOut() // ends the session here at once, and on the server in the background
        setNotice('')
        setSession(null)
      }}
    />
  )
}