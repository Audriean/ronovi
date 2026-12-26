// Keeps the whole site behind one shared password while it's private. SITE_LOCK in wrangler.jsonc turns it on,
// and the password is the Worker's SITE_PASSWORD secret. Nothing behind it runs, or uses the database, until the password is right.
const COOKIE = '__Host-gate', DAYS = 30, MIN_LENGTH = 12
const encode = text => new TextEncoder().encode(text)
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" }

const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('')
async function sign(password, text) {
  const key = await crypto.subtle.importKey('raw', encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, encode(text)))
}
// Both sides are signed first, so they have the same length and the time taken says nothing about the password.
async function same(password, a, b) {
  const [x, y] = await Promise.all([sign(password, a), sign(password, b)])
  let different = 0
  for (let i = 0; i < x.length; i++) different |= x.charCodeAt(i) ^ y.charCodeAt(i)
  return different === 0
}
async function isOpen(request, password) {
  const [, expires, signature] = (request.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d{1,15})\\.([0-9a-f]{64})(?:;|$)`)) ?? []
  return !!expires && Number(expires) > Date.now() && same(password, signature, await sign(password, `gate ${expires}`))
}

// The page doesn't say what is behind it.
const page = (message, status, form = true) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Private</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;background:#121215;color:#f7f7f8;font:16px system-ui,sans-serif}form{display:grid;gap:12px;width:min(320px,calc(100vw - 48px))}h1{margin:0;font-size:22px}p{margin:0;color:#ff8f8f}input,button{box-sizing:border-box;width:100%;padding:12px;border-radius:8px;border:1px solid #4a4a52;background:#1c1c21;color:inherit;font:inherit}button{border:0;background:#335fff;color:#fff;font-weight:600;cursor:pointer}</style>${form ? `<form method="post" action="/__gate"><h1>This site is private</h1><label for="password">Password</label><input id="password" name="password" type="password" required autofocus autocomplete="current-password">${message && `<p role="alert">${message}</p>`}<button>Enter</button></form>` : `<h1>${message}</h1>`}</html>`, { status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } })

// Returns the answer for somebody who isn't let in, or null to go on to the site.
export async function lock(request, env) {
  if (env.SITE_LOCK !== 'on') return null
  const { pathname, origin } = new URL(request.url)
  // The avatar program has its own key, which the site checks.
  if (/^\/api\/render\/(next|done)$/.test(pathname) && request.method === 'POST' && request.headers.has('authorization')) return null
  const password = (env.SITE_PASSWORD ?? '').trim()
  // Without a password the site stays shut instead of open.
  if (password.length < MIN_LENGTH) {
    console.warn(`The site is locked. Set the SITE_PASSWORD secret (${MIN_LENGTH} characters or more) to be able to get in.`)
    return page('This site is private', 503, false)
  }
  if (pathname === '/__gate' && request.method === 'POST') {
    const from = request.headers.get('origin')
    if (from && from !== 'null' && from !== origin) return page('Try again.', 403)
    if (env.GATE_LIMIT && !(await env.GATE_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? '' })).success) return page('Too many tries. Wait a minute.', 429)
    if (Number(request.headers.get('content-length') ?? Infinity) > 10000) return page('Wrong password.', 401)
    const given = new URLSearchParams(await request.text()).get('password')?.trim() ?? ''
    if (!await same(password, given, password)) return page('Wrong password.', 401)
    const expires = Date.now() + DAYS * 24 * 60 * 60 * 1000
    return new Response(null, { status: 303, headers: { ...headers, Location: '/', 'Set-Cookie': `${COOKIE}=${expires}.${await sign(password, `gate ${expires}`)}; Path=/; Max-Age=${DAYS * 24 * 60 * 60}; HttpOnly; Secure; SameSite=Lax` } })
  }
  if (await isOpen(request, password)) return null
  if (request.method === 'GET' && !/^\/(_h|api|v\d|cdn|brand)\//.test(pathname)) return page('', 401)
  return new Response(null, { status: 401, headers })
}
