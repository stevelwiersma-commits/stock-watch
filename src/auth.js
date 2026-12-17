// Sign-in helpers. The session token is kept in this browser (localStorage) for up to 7 days.
// The server only stores a hash of it, and ends the session when you sign out.
//
// Why not cookies? This site (github.io) and the Worker (workers.dev) are different websites, and
// browsers such as Safari and Firefox block cookies shared between different websites.
export const API = import.meta.env.VITE_API_URL || 'https://withered-river-a0b9.spidy752002.workers.dev'

const KEY = 'stock-session-v1'
let memory = null // used when the browser will not let us save anything

export function getSession() {
  if (memory && Date.parse(memory.expiresAt) > Date.now()) return memory
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    if (
      saved &&
      typeof saved.token === 'string' &&
      typeof saved.username === 'string' &&
      Date.parse(saved.expiresAt) > Date.now()
    ) {
      return saved
    }
  } catch {
    // Storage blocked or corrupted: treat as signed out.
  }
  return null
}

function saveSession({ token, username, expiresAt }) {
  memory = { token, username, expiresAt }
  try {
    localStorage.setItem(KEY, JSON.stringify(memory))
  } catch {
    // The session still works until the tab is closed.
  }
  return memory
}

export function clearSession() {
  memory = null
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}

async function post(path, body, token) {
  let res
  try {
    res = await fetch(new URL(path, API), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body || {}),
    })
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  let data = {}
  try {
    data = await res.json()
  } catch {
    // The reply was not JSON; use the generic message below.
  }
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}). Try again.`)
  return data
}

export async function signIn(username, password) {
  return saveSession(await post('/auth/login', { username, password }))
}

export async function createAccount(username, password, invite) {
  return saveSession(await post('/auth/register', { username, password, invite }))
}

// Signs out here immediately, then tells the server to end the session.
export async function signOut() {
  const session = getSession()
  clearSession()
  if (!session) return
  try {
    await post('/auth/logout', {}, session.token)
  } catch {
    // The session also expires on its own, so a failure here is not a problem.
  }
}
