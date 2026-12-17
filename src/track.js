// Counts one anonymous page view. Use the same file in both React projects
// (copy it to src/track.js), then call trackVisit('portfolio') or trackVisit('stock-watch').
//
// What it sends: the site name, the page path, and the host of the page that linked here.
// What it does not do: no cookies, nothing saved on the visitor's device, no IP address stored.
// It stays silent when the browser says "Do Not Track" or "Global Privacy Control",
// and it never runs on your own computer while you work on the site.

const API = import.meta.env.VITE_API_URL || 'https://withered-river-a0b9.spidy752002.workers.dev'

let sent = false

export function trackVisit(site) {
  try {
    if (sent) return // React can run effects twice in development; count once per page load
    sent = true
    if (import.meta.env.DEV) return
    if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl) return

    let referrer = ''
    try {
      referrer = new URL(document.referrer).hostname
    } catch {
      // No referrer, which is normal for direct visits.
    }

    // text/plain keeps this a "simple" request, so the browser skips the extra preflight check.
    fetch(`${API}/hit`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ site, path: location.pathname, referrer }),
      keepalive: true,
    }).catch(() => {
      // Tracking must never break the page, so failures are ignored.
    })
  } catch {
    // Same reason: ignore any problem.
  }
}
