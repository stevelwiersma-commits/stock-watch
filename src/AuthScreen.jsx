import { useState } from 'react'
import { createAccount, signIn } from './auth.js'

export default function AuthScreen({ notice, onSignedIn }) {
  const [mode, setMode] = useState('login') // 'login' or 'register'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [invite, setInvite] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const isLogin = mode === 'login'

  function switchMode(next) {
    setMode(next)
    setError('')
    setPassword('')
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const session = isLogin
        ? await signIn(username.trim(), password)
        : await createAccount(username.trim(), password, invite)
      onSignedIn(session)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <main className="auth">
        <h1>Watchlist</h1>
        <p className="auth-lead">
          Sign in to follow your companies with live prices and short AI summaries of the news.
        </p>
        {notice && <p className="muted" role="status">{notice}</p>}

        <div className="auth-tabs" role="group" aria-label="Sign in or create an account">
          <button type="button" aria-pressed={isLogin} onClick={() => switchMode('login')}>
            Sign in
          </button>
          <button type="button" aria-pressed={!isLogin} onClick={() => switchMode('register')}>
            Create account
          </button>
        </div>

        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="auth-username">Username</label>
          <input
            id="auth-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={64}
            required
          />

          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            minLength={isLogin ? undefined : 12}
            maxLength={128}
            required
          />
          {!isLogin && (
            <p className="field-hint">At least 12 characters. A few unrelated words works well.</p>
          )}

          {!isLogin && (
            <>
              <label htmlFor="auth-invite">Invite code</label>
              <input
                id="auth-invite"
                value={invite}
                onChange={(e) => setInvite(e.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="XXXX-XXXX-XXXX-XXXX"
                required
              />
              <p className="field-hint">Accounts are by invitation. Ask the site owner for a code.</p>
            </>
          )}

          {error && <p className="error" role="alert">{error}</p>}

          <button type="submit" disabled={busy}>
            {busy ? 'Please wait' : isLogin ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="muted small">
          Signing in keeps a session in this browser for up to 7 days; signing out ends it. Sign-in
          attempts are logged with the time, country, and browser, never passwords. Visits are counted
          anonymously, with no cookies and no IP addresses stored.
        </p>
      </main>
    </div>
  )
}
