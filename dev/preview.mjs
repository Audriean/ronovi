import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
if (existsSync(path.join(root, 'dev/.env'))) process.loadEnvFile(path.join(root, 'dev/.env'))

// discord.mjs reads its settings on import, so .env has to load first.
const { dataDir, get, run } = await import('./db.mjs')
const { ApiError, csrfFor, readJson, sameText } = await import('./http.mjs')
const accounts = await import('./accounts.mjs')
const discord = await import('./discord.mjs')
const { handleStaff } = await import('./staff.mjs')
const { siteApi } = await import('./site-api.mjs')
const { handleSettings, modeOf, profileExtras } = await import('./settings.mjs')
const { needsCode, startChallenge } = await import('./security.mjs')

const captures = path.join(root, 'reference/captures/2026-live')
const assetRoots = [path.join(root, 'dev/public'), path.join(root, 'website/site')]
const authSource = path.join(root, 'website/build-server-src/Rbx.Api/Site/AuthPage.cs')
const port = Number(process.env.PORT) || 5080
const origin = `http://localhost:${port}`

const previewUser = { id: 0, username: 'preview', displayName: 'Preview', createdAt: Date.now() }

const routes = [
  [/^\/home$/, 'home'],
  [/^\/(charts|discover)$/, 'charts'],
  [/^\/(catalog|marketplace)$/, 'catalog'],
  [/^\/catalog\/\d+/, 'item'],
  [/^\/bundles\/\d+/, 'bundle'],
  [/^\/badges\/\d+/, 'badge'],
  [/^\/games\/\d+/, 'game'],
  [/^\/users(\/\d+)?\/friends$/, 'friends'],
  [/^\/users(\/\d+)?\/profile$/, 'profile'],
  [/^\/users(\/\d+)?\/inventory$/, 'inventory'],
  [/^\/users(\/\d+)?\/favorites$/, 'favorites'],
  [/^\/my\/avatar$/, 'avatar'],
  [/^\/my\/messages$/, 'messages'],
  [/^\/my\/account$/, 'settings'],
  [/^\/trades?$/, 'trades'],
  [/^\/transactions$/, 'transactions'],
  [/^\/(communities|groups)\/create$/, 'community-create'],
  [/^\/(communities|groups)\/configure$/, 'community-configure'],
  [/^\/(communities|groups)\/\d+/, 'community'],
  [/^\/(my\/)?(communities|groups)$/, 'communities'],
  [/^\/search\/communities$/, 'communities'],
  [/^\/search\/users$/, 'users-search'],
  [/^\/(upgrades\/)?robux$/, 'robux'],
  [/^\/(plus|premium\/membership)$/, 'premium'],
  [/^\/redeem$/, 'redeem'],
  [/^\/(info\/[a-z-]+|sitemap|giftcards|users\/profile\/edit)$/, 'home'],
  [/^\/download$/, 'download'],
  [/^\/login\/forgot-password(-or-username)?$/, 'forgot'],
]
// No data behind these yet. /_preview still renders them.
const noRecords = new Set(['item', 'bundle', 'badge', 'game', 'community', 'community-configure'])
const redirects = {
  '/games': '/charts', '/premium': '/plus', '/login': '/', '/newlogin': '/', '/__admin': '/staff',
  '/giftcards-us': '/giftcards', '/signup': '/?mode=signup', '/CreateAccount': '/?mode=signup',
}

const cdnHosts = {
  js: 'js.rbxcdn.com', css: 'css.rbxcdn.com', static: 'static.rbxcdn.com', images: 'images.rbxcdn.com',
  'www-assets': 'www-assets.roblox.com', 'cms-media': 'cms-media.roblox.com', foundation: 'cdn.foundation.roblox.com',
}
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.json': 'application/json',
}
// Keeps pages from reaching roblox.com if a URL slips past rewrite().
const csp = "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; form-action 'self'"

function rewrite(text) {
  for (const [key, host] of Object.entries(cdnHosts))
    text = text.replace(new RegExp(`(?:https?:)?//${host.replaceAll('.', '\\.')}`, 'gi'), `${origin}/cdn/${key}`)
  return text.replace(/(?:https?:)?\/\/(?:([a-z0-9-]+)\.)?roblox\.com(?![a-z0-9.-])/gi,
    (_, sub) => !sub || sub.toLowerCase() === 'www' ? origin : `${origin}/_h/${sub}`)
}

const escapeHtml = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

async function capturePage(name, user, pageId, notReady = false) {
  const fields = { USERID: user.id, USERNAME: user.username, DISPLAYNAME: user.displayName, PAGEID: pageId, UNIVERSEID: pageId, PAGENAME: 'Ronovi' }
  const fill = text => text.replace(/\[\[RBX:([A-Z]+)\]\]/g, (token, key) => key in fields ? escapeHtml(String(fields[key])) : token)
  const [raw, manifest] = await Promise.all([
    readFile(path.join(captures, name, 'page.html'), 'utf8'),
    readFile(path.join(captures, 'manifest.json'), 'utf8').then(JSON.parse),
  ])
  const subject = name === 'profile' ? get('SELECT username FROM users WHERE id = ?', Number(pageId)) : null
  const title = notReady ? 'Ronovi' : (manifest[name]?.title ?? 'Ronovi').replace('[[RBX:USERNAME]]', () => escapeHtml(subject?.username ?? user.username))
  const html = rewrite(raw)
    .replace('data-profile-id="[[RBX:USERID]]"', () => `data-profile-id="${pageId}"`)
    .replace(/<script\b[^>]*\bsrc=["'][^"']*(?:px-cloud\.net|googletagmanager\.com)[^"']*["'][^>]*>\s*<\/script>/gi, '')
    .replace(/\sintegrity=(["'])[^"']*\1/gi, '')
    .replaceAll('[[RBX:TITLE]]', () => title)
    .replace(/href="[^"]*\.ico"/gi, 'href="/brand/favicon.png"')
    .replace(/(<link\b[^>]*rel="apple-touch-icon"[^>]*href=")[^"]*/gi, '$1/brand/app-icon.png')
    .replace(/<head\b[^>]*>/i, tag => `${tag}<script src="/brand/shim.js"></script>`)
    .replace('</head>', () => '<link rel="stylesheet" href="/brand/brand.css"></head>')
    .replace('</body>', () => pageScripts(user) + '</body>')
    .replace(/(<body\b[^>]*\bclass=")(?:([^"]*)\btheme-default\b)?/, (_, start, before = '') => `${start}${before}theme-${user.theme ?? 'default'} ${modeClass[user.mode] ?? modeClass.light} `)
  return fill(name === 'settings' ? settingsPage(html) : html)
}

const modeClass = { light: 'color-mode-light light-theme', dark: 'color-mode-dark dark-theme', system: 'color-mode-system' }

const settingsPage = html => html
  .replace(/<script\b[^>]*data-bundlename="(?:UserSettings|PaymentMethodsSetting)"[^>]*><\/script>/g, '')
  .replace('<div id="react-user-account-base"></div>', '<div id="ronovi-settings"></div>')
  .replace('</head>', '<link rel="stylesheet" href="/brand/dialog.css"><link rel="stylesheet" href="/brand/settings.css"></head>')
  .replace('</body>', '<script type="module" src="/brand/settings.js"></script></body>')

const pageScripts = user => (user.isStaff ? '<script>window.ronoviStaff = true</script>' : '')
  + ['brand', 'local', 'discord', 'economy'].map(name => `<script src="/brand/${name}.js" defer></script>`).join('')

async function authPage() {
  const source = (await readFile(authSource, 'utf8')).replaceAll('\r\n', '\n')
  const page = source.match(/const string Page = """\n([\s\S]*?)\n"""/)?.[1]
  if (!page) throw new Error('Page template not found in AuthPage.cs')
  return page
    .replaceAll('__RBX_CSS__', '[]')
    .replaceAll('__RBX_JS__', '[]')
    .replace('__AUTH_CONFIG__', () => JSON.stringify({ siteKey: '', challengeRequired: false, testSite: null }))
    .replace(/<video\b[\s\S]*?<\/video>/, '')
    .replace("'Verify with Discord before signing up. A Tester role is required.'", "'Verify with Discord before signing up.'")
    .replace('</head>', () => '<link rel="stylesheet" href="/brand/brand.css"><link rel="stylesheet" href="/brand/dialog.css"></head>')
    .replace('</body>', () => '<script src="/brand/discord.js"></script><script src="/brand/login-code.js"></script></body>')
}

async function indexPage() {
  const names = Object.keys(JSON.parse(await readFile(path.join(captures, 'manifest.json'), 'utf8')))
  const links = names.map(n => `<li><a href="/_preview/${encodeURIComponent(n)}">${escapeHtml(n)}</a></li>`).join('')
  return `<!doctype html><meta charset="utf-8"><title>Ronovi preview</title><h1>Captured pages</h1><ul>${links}</ul>`
}

const cdnCache = new Map()
// The scripts build absolute links from location.hostname, which drops the port.
const withPort = text => text.replace(/(location\.protocol,"\/\/?"\)\.concat\(window\.location\.)hostname\b/g, '$1host')

async function cdn(key, rest) {
  const id = `${key}/${rest}`
  if (cdnCache.has(id)) return cdnCache.get(id)
  const res = await fetch(`https://${cdnHosts[key]}/${rest}`, { signal: AbortSignal.timeout(20000) })
  if (!res.ok) return { status: res.status, type: 'text/plain', body: '' }
  const type = res.headers.get('content-type') ?? 'application/octet-stream'
  const body = /javascript|css|json/.test(type) ? withPort(rewrite(await res.text())) : Buffer.from(await res.arrayBuffer())
  const entry = { status: 200, type, body }
  cdnCache.set(id, entry)
  return entry
}

function send(res, status, type, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', ...headers })
  res.end(body)
}
const sendHtml = (res, body, status = 200) => send(res, status, types['.html'], body)
const sendJson = (res, body, status = 200, headers) => send(res, status, types['.json'], JSON.stringify(body), headers)
const redirect = (res, to) => send(res, 302, 'text/plain', '', { Location: to })
const safePath = to => typeof to === 'string' && /^\/(?![\/\\])[^\\\s]*$/.test(to) ? to : null
const withNotice = (to, notice) => to + (to.includes('?') ? '&' : '?') + 'discord=' + notice

const isApi = pathname => /^\/(_h|api|v1|v2)\/|^\/my\/settings\/json$/.test(pathname)

async function api(req, res, url, pathname, user) {
  const { method } = req
  let body = {}
  if (method !== 'GET' && method !== 'HEAD') {
    const expected = csrfFor(accounts.sessionToken(req))
    if ((req.headers.origin && req.headers.origin !== origin) || !sameText(req.headers['x-csrf-token'] ?? '', expected))
      return sendJson(res, { errors: [{ code: 0, message: 'Token Validation Failed' }] }, 403, { 'x-csrf-token': expected })
    if (Number(req.headers['content-length']) > 0 && /json/i.test(req.headers['content-type'] ?? '')) body = await readJson(req)
  }
  if (pathname.startsWith('/api/staff/')) return sendJson(res, handleStaff(user, method, pathname, url.searchParams, body))
  if (method === 'GET' && pathname === '/api/ronovi/discord')
    return sendJson(res, { configured: discord.configured, pending: user ? null : discord.pending(req)?.name ?? null, linked: user?.discordName ?? null })
  if (/^\/api\/ronovi\/settings(\/|$)/.test(pathname)) return sendJson(res, await handleSettings({ req, res, method, pathname, body, user }))
  const profile = pathname.match(/^\/api\/ronovi\/profile\/(\d{1,15})$/)
  if (method === 'GET' && profile && user) return sendJson(res, profileExtras(Number(profile[1])))
  if (method === 'POST' && pathname === '/v2/login') return sendJson(res, await accounts.login(req, res, body))
  if (method === 'POST' && pathname === '/v1/signup') return sendJson(res, await accounts.signup(req, res, body))
  const result = await siteApi({ req, res, method, pathname, query: url.searchParams, body, user })
  if (result === undefined) throw new ApiError(404, 'Not available on this server.')
  return sendJson(res, result)
}

async function discordRoute(req, res, url, pathname, user) {
  if (pathname === '/auth/discord/callback') {
    const attempt = discord.finish(req, res, url.searchParams.get('state'))
    if (!attempt) return redirect(res, user ? '/my/account?discord=expired' : '/?mode=login&discord=expired')
    const back = attempt.mode === 'link' ? attempt.returnTo : `/?mode=${attempt.mode}`
    const code = url.searchParams.get('code')
    if (!code) return redirect(res, withNotice(back, 'canceled'))
    const account = await discord.exchange(origin, code, attempt.verifier)
    if (!account) return redirect(res, withNotice(back, 'failed'))
    if (attempt.mode === 'link') {
      if (user?.id !== attempt.userId) return redirect(res, '/?mode=login&discord=expired')
      if (user.twoStep === 'discord') return redirect(res, withNotice(back, 'locked'))
      return redirect(res, withNotice(back, accounts.linkDiscord(user.id, account) ? 'linked' : 'taken'))
    }
    const owner = get('SELECT * FROM users WHERE discordId = ?', account.id)
    if (!owner) {
      discord.setPending(res, account)
      return redirect(res, '/?mode=signup' + (attempt.mode === 'login' ? '&discord=new' : ''))
    }
    if (accounts.activeBan(owner.id)) return redirect(res, '/?mode=login&discord=banned')
    run('UPDATE users SET discordName = ? WHERE id = ?', account.name, owner.id)
    // Signing in with Discord already proves what a Discord code would.
    if (owner.twoStep === 'app' && needsCode(req, owner)) {
      await startChallenge(res, owner)
      return redirect(res, '/?mode=login&code=app&returnUrl=' + encodeURIComponent(attempt.returnTo))
    }
    accounts.startSession(req, res, owner.id)
    return redirect(res, attempt.returnTo)
  }

  const mode = pathname === '/auth/discord' ? (user ? 'link' : 'login') : pathname.match(/^\/auth\/discord\/(login|signup|link)$/)?.[1]
  if (!mode) throw new ApiError(404, 'Not found.')
  if (mode === 'link' && !user) return redirect(res, '/?mode=login')
  if (mode !== 'link' && user) return redirect(res, '/home')
  const returnTo = safePath(url.searchParams.get('return')) ?? (mode === 'link' ? '/my/account' : '/home')
  if (!discord.configured) return redirect(res, withNotice(mode === 'link' ? returnTo : `/?mode=${mode}`, 'off'))
  return redirect(res, discord.begin(res, origin, { mode, userId: user?.id, returnTo }))
}

async function handle(req, res) {
  // Stops other sites reaching this server by pointing their own domain at 127.0.0.1.
  if (req.headers.host !== `localhost:${port}`) return send(res, 421, 'text/plain', `Open ${origin}`)
  const url = new URL(req.url, origin)
  const pathname = decodeURIComponent(url.pathname).replace(/(.)\/$/, '$1')
  const user = accounts.currentUser(req)
  if (user) user.mode = modeOf(req)

  if (isApi(pathname)) return api(req, res, url, pathname, user)
  if (!['GET', 'HEAD'].includes(req.method)) throw new ApiError(405, 'Method not allowed.')
  if (/^\/auth\/discord(\/|$)/.test(pathname)) return discordRoute(req, res, url, pathname, user)

  const asset = url.pathname.match(/^\/cdn\/([a-z-]+)\/(.+)$/)
  if (asset && Object.hasOwn(cdnHosts, asset[1])) {
    const { status, type, body } = await cdn(asset[1], asset[2])
    return send(res, status, type, body)
  }

  if (path.extname(pathname) in types && !pathname.startsWith('/_preview')) {
    for (const folder of assetRoots) {
      const file = path.resolve(folder, '.' + pathname)
      const body = file.startsWith(folder + path.sep) && await readFile(file).catch(() => null)
      if (body) return send(res, 200, types[path.extname(file)], body)
    }
    console.warn('missing', pathname)
    return send(res, 404, 'text/plain', 'Not found')
  }

  if (redirects[pathname]) return redirect(res, redirects[pathname])
  if (pathname === '/') return user ? redirect(res, '/home') : sendHtml(res, await authPage())
  if (pathname === '/_preview') return sendHtml(res, await indexPage())
  if (pathname === '/staff') {
    if (!user) return redirect(res, '/?mode=login&returnUrl=/staff')
    if (user.isStaff) return sendHtml(res, await readFile(path.join(assetRoots[0], 'staff/index.html')))
  }

  const own = user && pathname.match(/^\/users\/(profile|inventory|favorites)$/)?.[1]
  if (own) return redirect(res, `/users/${user.id}/${own}${url.search}`)

  const pageId = pathname.match(/\/(\d+)/)?.[1] ?? String(user?.id ?? 1)
  const named = pathname.match(/^\/_preview\/([a-z-]+)$/)?.[1]
  if (named) return sendHtml(res, await capturePage(named, user ?? previewUser, pageId))
  const name = routes.find(([pattern]) => pattern.test(pathname))?.[1]
  if (name && !user && !['forgot', 'download'].includes(name)) return redirect(res, '/?mode=login&returnUrl=' + encodeURIComponent(pathname))
  const missing = noRecords.has(name) || (/^\/users\/\d+\//.test(pathname) && !get('SELECT 1 FROM users WHERE id = ?', Number(pageId)))
  if (name && !missing) return sendHtml(res, await capturePage(name, user ?? previewUser, pageId, name === 'home' && pathname !== '/home'))
  return sendHtml(res, await capturePage(user ? 'notfound' : 'notfound-anon', user ?? previewUser, pageId), 404)
}

async function firstRun() {
  if (get('SELECT id FROM users LIMIT 1')) return
  const password = randomBytes(12).toString('base64url')
  const file = path.join(dataDir, 'first-login.txt')
  await accounts.createUser({ username: 'Ronovi', password, birthday: '2000-01-01', isStaff: true })
  writeFileSync(file, `Username: Ronovi\nPassword: ${password}\n`, { mode: 0o600 })
  console.log(`Created the first staff account. Its login is in ${path.relative(root, file)}`)
}

const makeStaff = process.argv.indexOf('--make-staff')
if (makeStaff > 0) {
  const name = process.argv[makeStaff + 1] ?? ''
  const { changes } = run('UPDATE users SET isStaff = 1 WHERE username = ?', name)
  console.log(changes ? `${name} is now staff.` : `No player is named "${name}".`)
  process.exit(changes ? 0 : 1)
}

await firstRun()
http.createServer((req, res) => handle(req, res).catch(err => {
  const missing = err.code === 'ENOENT' || err instanceof URIError
  const status = err instanceof ApiError ? err.status : missing ? 404 : 500
  if (status === 500) console.error(req.url, err)
  if (res.headersSent) return res.end()
  sendJson(res, { errors: [{ code: err instanceof ApiError ? err.code : 0, message: err instanceof ApiError ? err.message : missing ? 'Not found.' : 'Something went wrong. Try again.' }] }, status, err.headers)
})).listen(port, 'localhost', () => console.log(`Ronovi: ${origin}  (all pages: ${origin}/_preview)${discord.configured ? '' : '\nDiscord sign-in is off: copy dev/.env.example to dev/.env and add your Client ID.'}`))
