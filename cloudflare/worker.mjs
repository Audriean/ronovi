import { DurableObject } from 'cloudflare:workers'
import { cdnHosts, csp, localize, sourceOf } from '../dev/cdn.mjs'
import { fixedAnswer } from '../dev/fixed.mjs'
import { lock } from './lock.mjs'
import { useStorage } from './sqlite.mjs'

const DAY = 24 * 60 * 60

export default {
  async fetch(request, env, ctx) {
    const locked = await lock(request, env)
    if (locked) return locked
    const url = new URL(request.url)
    // These never need the database.
    if (/^\/(brand\/|staff\/(fonts\/|.+\.(js|css)$))/.test(url.pathname)) return env.ASSETS.fetch(request)
    const asset = url.pathname.match(/^\/cdn\/([a-z-]+)\/(.+)$/)
    if (asset && Object.hasOwn(cdnHosts, asset[1]) && request.method === 'GET') return cdn(url, asset[1], asset[2], ctx)
    const fixed = await fixedAnswer(request.method, url.pathname, () => request.clone().json().then(body => body ?? {}, () => ({})))
    if (fixed) return new Response(fixed.body, { status: fixed.status, headers: { 'Content-Type': fixed.type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': request.method === 'GET' ? `public, max-age=${DAY}` : 'no-store' } })
    // One object holds the accounts database, so every request sees the same data.
    try {
      return await env.SITE.get(env.SITE.idFromName('site')).fetch(request)
    } catch (err) {
      console.error('The database part of the site did not answer:', err)
      return unavailable(url.pathname)
    }
  },
}

function unavailable(pathname) {
  const page = !/^\/(_h|api|v\d)\//.test(pathname), message = "Rovix can't be reached right now. Try again later."
  const body = page ? `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Rovix</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:16px;background:#121215;color:#f7f7f8;font:16px system-ui,sans-serif;text-align:center}</style><img src="/brand/app-icon.png" alt="" width="72"><p>${message}</p></html>` : JSON.stringify({ errors: [{ code: 0, message }] })
  return new Response(body, { status: 503, headers: { 'Content-Type': page ? 'text/html; charset=utf-8' : 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '300' } })
}

async function cdn(url, key, rest, ctx) {
  const cacheKey = url.origin + url.pathname
  const cached = await caches.default.match(cacheKey)
  if (cached) return cached
  const source = await fetch(sourceOf(key, rest), { signal: AbortSignal.timeout(20000) })
  const type = source.headers.get('content-type') ?? 'application/octet-stream'
  const headers = { 'Content-Type': source.ok ? type : 'text/plain', 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': source.ok ? `public, max-age=${key === 'discord' ? 30 * DAY : DAY}` : 'no-store' }
  if (!source.ok) return new Response('', { status: source.status, headers })
  const response = new Response(/javascript|css|json/.test(type) ? localize(await source.text(), url.origin) : source.body, { headers })
  ctx.waitUntil(caches.default.put(cacheKey, response.clone()))
  return response
}

export class Site extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    useStorage(ctx.storage)
    ctx.blockConcurrencyWhile(async () => {
      // The app opens its database on import, so it can only load once storage is set.
      this.app = await import('../dev/app.mjs')
      this.app.useFiles(assetFiles(env.ASSETS))
      await createOwner(env.RONOVI_OWNER_PASSWORD)
    })
  }

  async fetch(request) {
    const { origin } = new URL(request.url)
    const res = new NodeResponse(origin.startsWith('https:'))
    await this.app.handle(origin, nodeRequest(request), res)
    return new Response(request.method === 'HEAD' || [204, 304].includes(res.status) ? null : res.body, { status: res.status, headers: res.headers })
  }
}

function assetFiles(assets) {
  const load = pathname => assets.fetch(new URL(encodeURI(pathname), 'https://assets.local'))
  const text = async pathname => {
    const res = await load(pathname)
    if (!res.ok) throw Object.assign(new Error(`Missing ${pathname}`), { code: 'ENOENT' })
    return res.text()
  }
  return {
    capture: name => text('/_private/captures/' + name),
    authSource: () => text('/_private/auth-page.txt'),
    async asset(pathname) {
      const target = new URL(encodeURI(pathname), 'https://assets.local').pathname
      if (/^\/+_private(\/|$)/i.test(target)) return null
      const res = await load(target)
      return res.ok ? new Uint8Array(await res.arrayBuffer()) : null
    },
  }
}

async function createOwner(password) {
  const { get } = await import('../dev/db.mjs')
  if (get('SELECT 1 FROM users WHERE isStaff = 1 LIMIT 1')) return
  if (!password || password.length < 8) return console.warn('No staff account exists. Set the RONOVI_OWNER_PASSWORD secret (8 characters or more) to create one named Rovix.')
  const { createUser, usernameTaken } = await import('../dev/accounts.mjs')
  if (usernameTaken('Rovix')) return console.warn('The staff account was not created because a player already has the name Rovix.')
  await createUser({ username: 'Rovix', password, birthday: '2000-01-01', isStaff: true })
}

// The parts of Node's request and response that the app uses.
const nodeRequest = request => ({
  method: request.method,
  url: request.url.slice(new URL(request.url).origin.length),
  headers: Object.fromEntries(request.headers),
  socket: { remoteAddress: request.headers.get('cf-connecting-ip') ?? '' },
  async *[Symbol.asyncIterator]() { if (request.body) yield* request.body },
})

class NodeResponse {
  status = 200
  body = ''
  headers = new Headers()
  headersSent = false
  constructor(secure) { this.secure = secure }
  appendHeader(name, value) {
    this.headers.append(name, this.secure && name === 'Set-Cookie' ? value + '; Secure' : value)
  }
  writeHead(status, headers = {}) {
    this.status = status
    for (const [name, value] of Object.entries(headers)) this.headers.set(name, value)
    this.headersSent = true
    return this
  }
  end(body = '') { this.body = body }
}
