// Talks to your Cloudflare Worker, which holds the data key.
// The key never appears in this website's code.
const API = import.meta.env.VITE_API_URL || 'https://withered-river-a0b9.spidy752002.workers.dev'

async function get(path, params) {
  const url = new URL(path, API)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)

  const res = await fetch(url)
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body = await res.json()
      if (body.error) message = body.error
    } catch {
      // The response was not JSON; keep the generic message.
    }
    throw new Error(message)
  }
  return res.json()
}

// Returns { AAPL: { c, d, dp, h, l, o, pc, t }, ... }
export function getQuotes(symbols) {
  return get('/quote', { symbols: symbols.join(',') })
}

// Returns [{ symbol, description }, ...]
export async function searchSymbols(query) {
  const data = await get('/search', { q: query })
  return data.results
}

// Returns { symbol, name, summary, generatedAt, sources: [{ headline, source, date, url }], cached? }
export function explainStock(symbol) {
  return get('/explain', { symbol })
}

// Returns { symbols, summary, generatedAt, sources: [{ symbol, headline, source, date, url }], cached? }
export function getBriefing(symbols) {
  return get('/briefing', { symbols: symbols.join(',') })
}