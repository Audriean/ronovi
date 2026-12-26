import path from 'node:path'
import { get, getMeta, run } from './db.mjs'
import { ApiError, csrfFor, readJson, sameText } from './http.mjs'
import * as accounts from './accounts.mjs'
import * as discord from './discord.mjs'
import { cdn, cdnHosts, csp, rewrite } from './cdn.mjs'
import { avatarApi } from './avatar.mjs'
import { communitiesApi, setIcon } from './communities.mjs'
import { frameOf, plateOf } from './decorations.mjs'
import { mediaOf, readUpload, serveMedia, uploadLimit } from './media.mjs'
import { friendsApi, profileApi } from './profile.mjs'
import { skeleton } from './public/brand/pages/skeleton.js'
import { renderApi, renderedPicture } from './render.mjs'
import { findItem } from './catalog.mjs'
import { festive } from './christmas.mjs'
import { downloadLinks, handleStaff } from './staff.mjs'
import { siteApi } from './site-api.mjs'
import { handleSettings, modeOf, prefsOf } from './settings.mjs'
import { needsCode, startChallenge } from './security.mjs'

// Set by the host: preview.mjs reads from disk, cloudflare/worker.mjs from the deployed assets.
let files
export const useFiles = next => { files = next }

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
  [/^\/users\/profile\/edit$/, 'profile-edit'],
  [/^\/(info\/[a-z-]+|sitemap|giftcards)$/, 'note'],
  [/^\/download$/, 'download'],
  [/^\/login\/forgot-password(-or-username)?$/, 'forgot'],
]
// No data behind these yet. /_preview still renders them.
const noRecords = new Set(['badge', 'game', 'community-configure'])
// Pages written for this site. They use a captured page's header, menu and footer, and public/brand/pages has a script for each.
const ownPages = {
  home: 'Home', profile: 'Profile', 'profile-edit': 'Edit profile', avatar: 'Avatar Editor', friends: 'Friends', communities: 'Communities', community: 'Community',
  'community-create': 'Create Community', download: 'Download', note: 'Rovix',
}
const redirects = {
  '/games': '/charts', '/premium': '/plus', '/login': '/', '/newlogin': '/', '/__admin': '/staff',
  '/giftcards-us': '/giftcards', '/signup': '/?mode=signup', '/CreateAccount': '/?mode=signup',
}

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.json': 'application/json',
}
const escapeHtml = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

// The page's own app is swapped for ours, which first shows a skeleton so nothing is ever blank.
async function ownPage(name, signedIn) {
  const base = signedIn ? 'communities' : 'notfound-anon'
  const raw = (await files.capture(`${base}/page.html`)).replace(/<script\b[^>]*data-bundlename="GroupSearch"[^>]*>\s*<\/script>/g, '')
  const start = raw.indexOf('id="content"'), open = raw.indexOf('>', start) + 1, end = raw.indexOf('</main>', open)
  return raw.slice(0, open) + `<div id="rovix-page" class="rovix-page rovix-${name}" data-page="${name}">${skeleton(name)}</div></div>` + raw.slice(end)
}

async function capturePage(origin, name, user, pageId, signedIn = true) {
  const fields = { USERID: user.id, USERNAME: user.username, DISPLAYNAME: user.displayName, PAGEID: pageId, UNIVERSEID: pageId, PAGENAME: 'Rovix' }
  const fill = text => text.replace(/\[\[RBX:([A-Z]+)\]\]/g, (token, key) => key in fields ? escapeHtml(String(fields[key])) : token)
  const [raw, manifest] = await Promise.all([
    Object.hasOwn(ownPages, name) ? ownPage(name, signedIn) : files.capture(`${name}/page.html`),
    files.capture('manifest.json').then(JSON.parse),
  ])
  const subject = name === 'profile' ? get('SELECT username FROM users WHERE id = ?', Number(pageId)) : null
  const community = name === 'community' ? get('SELECT name FROM communities WHERE id = ?', Number(pageId)) : null
  const own = name === 'note' ? 'Rovix' : `${subject?.username ?? community?.name ?? ownPages[name]} - Rovix`
  const title = Object.hasOwn(ownPages, name) ? escapeHtml(own) : (manifest[name]?.title ?? 'Rovix').replace('[[RBX:USERNAME]]', () => escapeHtml(user.username))
  const html = rewrite(raw, origin)
    .replace('data-profile-id="[[RBX:USERID]]"', () => `data-profile-id="${pageId}"`)
    .replace(/<script\b[^>]*\bsrc=["'][^"']*(?:px-cloud\.net|googletagmanager\.com)[^"']*["'][^>]*>\s*<\/script>/gi, '')
    .replace(/\sintegrity=(["'])[^"']*\1/gi, '')
    .replaceAll('[[RBX:TITLE]]', () => title)
    .replace(/href="[^"]*\.ico"/gi, 'href="/brand/favicon.png"')
    .replace(/(<link\b[^>]*rel="apple-touch-icon"[^>]*href=")[^"]*/gi, '$1/brand/app-icon.png')
    .replace(/<head\b[^>]*>/i, tag => `${tag}<script src="/brand/shim.js"></script>`)
    .replace(/<title>[\s\S]*?<\/title>/i, tag => Object.hasOwn(ownPages, name) ? `<title>${title}</title>` : tag)
    .replace('</head>', () => '<link rel="stylesheet" href="/brand/brand.css"><link rel="stylesheet" href="/brand/dialog.css"><link rel="stylesheet" href="/brand/pages/pages.css"></head>')
    .replace('</body>', () => pageScripts(user, name) + '</body>')
    .replace(/(<body\b[^>]*\bclass=")(?:([^"]*)\btheme-default\b)?/, (_, start, before = '') => `${start}${before}theme-${user.theme ?? 'default'} ${modeClass[user.mode] ?? modeClass.light} rovix-icons-${prefsOf(user).icons} ${prefsOf(user).hideMenu ? 'rovix-hide-menu ' : ''}`)
  return fill(name === 'settings' ? settingsPage(html) : html)
}

const modeClass = { light: 'color-mode-light light-theme', dark: 'color-mode-dark dark-theme', system: 'color-mode-system' }

const settingsPage = html => html
  .replace(/<script\b[^>]*data-bundlename="(?:UserSettings|PaymentMethodsSetting)"[^>]*><\/script>/g, '')
  .replace('<div id="react-user-account-base"></div>', `<div id="ronovi-settings">${skeleton('settings')}</div>`)
  .replace('</head>', '<link rel="stylesheet" href="/brand/settings.css"></head>')
  .replace('</body>', '<script type="module" src="/brand/settings.js"></script></body>')

function pageScripts(user, name) {
  const site = { id: user.id, staff: !!user.isStaff, page: name, background: mediaOf(user.backgroundId), frame: frameOf(user), plate: plateOf(user), notice: getMeta('notice') || null }
  return `<script>window.rovix = ${JSON.stringify(site).replaceAll('<', '\\u003c')}</script>`
    + ['brand', 'icons', 'local', 'discord', 'economy'].map(script => `<script src="/brand/${script}.js" defer></script>`).join('')
    + '<script type="module" src="/brand/pages/leave.js"></script>'
    + (Object.hasOwn(ownPages, name) ? `<script type="module" src="/brand/pages/${name}.js"></script>` : '')
}

async function authPage() {
  const source = (await files.authSource()).replaceAll('\r\n', '\n')
  const page = source.match(/const string Page = """\n([\s\S]*?)\n"""/)?.[1]
  if (!page) throw new Error('Page template not found in AuthPage.cs')
  return page
    .replaceAll('__RBX_CSS__', '[]')
    .replaceAll('__RBX_JS__', '[]')
    .replace('__AUTH_CONFIG__', () => JSON.stringify({ siteKey: '', challengeRequired: false, testSite: null }))
    .replace("'Verify with Discord before signing up. A Tester role is required.'", "'Verify with Discord before signing up.'")
    .replace('</head>', () => '<link rel="stylesheet" href="/brand/brand.css"><link rel="stylesheet" href="/brand/dialog.css"></head>')
    .replace('</body>', () => '<script src="/brand/discord.js"></script><script src="/brand/login-code.js"></script></body>')
}

async function indexPage() {
  const names = Object.keys(JSON.parse(await files.capture('manifest.json')))
  const links = names.map(n => `<li><a href="/_preview/${encodeURIComponent(n)}">${escapeHtml(n)}</a></li>`).join('')
  return `<!doctype html><meta charset="utf-8"><title>Rovix preview</title><h1>Captured pages</h1><ul>${links}</ul>`
}

function send(res, status, type, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', ...headers })
  res.end(body)
}
const sendHtml = (res, body, status = 200, user = null) => send(res, status, types['.html'], festive(body, prefsOf(user)))
const sendJson = (res, body, status = 200, headers) => send(res, status, types['.json'], JSON.stringify(body), headers)
const redirect = (res, to) => send(res, 302, 'text/plain', '', { Location: to })
const safePath = to => typeof to === 'string' && /^\/(?![\/\\])[^\\\s]*$/.test(to) ? to : null
const withNotice = (to, notice) => to + (to.includes('?') ? '&' : '?') + 'discord=' + notice

const isApi = pathname => /^\/(_h|api|v1|v2)\/|^\/my\/settings\/json$/.test(pathname)

async function api(origin, req, res, url, pathname, user) {
  const { method } = req
  let body = {}
  if (pathname.startsWith('/api/render/')) return sendJson(res, await renderApi(req, pathname, () => readJson(req, 8 * 1024 * 1024)))
  if (method !== 'GET' && method !== 'HEAD') {
    const expected = csrfFor(accounts.sessionToken(req))
    if ((req.headers.origin && req.headers.origin !== origin) || !sameText(req.headers['x-csrf-token'] ?? '', expected))
      return sendJson(res, { errors: [{ code: 0, message: 'Token Validation Failed' }] }, 403, { 'x-csrf-token': expected })
    if (Number(req.headers['content-length']) > 0 && /json/i.test(req.headers['content-type'] ?? '')) body = await readJson(req)
  }
  if (pathname.startsWith('/api/staff/')) return sendJson(res, await handleStaff(user, method, pathname, url.searchParams, body))
  if (method === 'GET' && pathname === '/api/ronovi/discord')
    return sendJson(res, { configured: discord.configured, pending: user ? null : discord.pending(req)?.name ?? null, linked: user?.discordName ?? null })
  const context = { req, res, method, pathname, query: url.searchParams, body, user }
  const upload = async limit => { if (!user) throw new ApiError(401, 'Log in first.'); return readUpload(req, limit) }
  if (method === 'POST' && pathname === '/api/ronovi/settings/background') context.upload = await upload(uploadLimit(user ?? {}))
  if (/^\/api\/ronovi\/settings(\/|$)/.test(pathname)) return sendJson(res, await handleSettings(context))
  if (/^\/api\/ronovi\/avatar(\/|$)/.test(pathname)) return sendJson(res, await avatarApi(context))
  const icon = pathname.match(/^\/api\/ronovi\/communities\/(\d{1,15})\/icon$/)
  if (method === 'POST' && icon) return sendJson(res, setIcon(icon[1], user, await upload(2 * 1024 * 1024)))
  if (/^\/api\/ronovi\/communities(\/|$)/.test(pathname)) return sendJson(res, communitiesApi(context))
  if (pathname.startsWith('/api/ronovi/profile/')) return sendJson(res, await profileApi(context))
  if (method === 'GET' && pathname === '/api/ronovi/friends') return sendJson(res, friendsApi(context))
  if (method === 'GET' && pathname === '/api/ronovi/downloads') return sendJson(res, { links: downloadLinks() })
  if (method === 'POST' && pathname === '/v2/login') return sendJson(res, await accounts.login(req, res, body))
  if (method === 'POST' && pathname === '/v1/signup') return sendJson(res, await accounts.signup(req, res, body))
  const result = await siteApi({ req, res, method, pathname, query: url.searchParams, body, user })
  if (result === undefined) throw new ApiError(404, 'Not available on this server.')
  return sendJson(res, result)
}

async function discordRoute(origin, req, res, url, pathname, user) {
  if (pathname === '/auth/discord/callback') {
    const attempt = discord.finish(req, res, url.searchParams.get('state'))
    if (!attempt) return redirect(res, user ? '/my/account?discord=expired' : '/?mode=login&discord=expired')
    const back = attempt.mode === 'link' ? attempt.returnTo : `/?mode=${attempt.mode}`
    const code = url.searchParams.get('code')
    if (!code) return redirect(res, withNotice(back, 'canceled'))
    const { account, failure } = await discord.exchange(origin, code, attempt.verifier)
    if (!account) return redirect(res, withNotice(back, failure))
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
    run('UPDATE users SET discordName = ?, discordAvatar = ? WHERE id = ?', account.name, account.avatar ?? null, owner.id)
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

async function route(origin, req, res) {
  const url = new URL(req.url, origin)
  const pathname = decodeURIComponent(url.pathname).replace(/(.)\/$/, '$1')
  const user = accounts.currentUser(req)
  if (user) user.mode = modeOf(req)

  if (isApi(pathname)) return api(origin, req, res, url, pathname, user)
  if (!['GET', 'HEAD'].includes(req.method)) throw new ApiError(405, 'Method not allowed.')
  if (/^\/auth\/discord(\/|$)/.test(pathname)) return discordRoute(origin, req, res, url, pathname, user)

  const asset = url.pathname.match(/^\/cdn\/([a-z-]+)\/(.+)$/)
  if (asset && Object.hasOwn(cdnHosts, asset[1])) {
    const { status, type, body } = await cdn(origin, asset[1], asset[2])
    return send(res, status, type, body)
  }

  const rendered = renderedPicture(pathname)
  if (rendered) return send(res, 200, rendered.type, rendered.body, { 'Cache-Control': 'public, max-age=31536000, immutable' })
  if (path.extname(pathname) in types && !pathname.startsWith('/_preview')) {
    const body = await files.asset(pathname)
    if (body) return send(res, 200, types[path.extname(pathname)], body)
    console.warn('missing', pathname)
    return send(res, 404, 'text/plain', 'Not found')
  }

  const media = serveMedia(pathname, req.headers.range)
  if (media) return send(res, media.status, media.type, media.body, media.headers)

  if (redirects[pathname]) return redirect(res, redirects[pathname])
  if (pathname === '/') return user ? redirect(res, '/home') : sendHtml(res, await authPage())
  if (pathname === '/_preview') return sendHtml(res, await indexPage())
  if (pathname === '/staff') {
    if (!user) return redirect(res, '/?mode=login&returnUrl=/staff')
    if (user.isStaff) return sendHtml(res, await files.asset('/staff/index.html'), 200, user)
  }

  const own = user && pathname.match(/^\/users\/(profile|inventory|favorites)$/)?.[1]
  if (own) return redirect(res, `/users/${user.id}/${own}${url.search}`)

  const pageId = pathname.match(/\/(\d+)/)?.[1] ?? String(user?.id ?? 1)
  const named = pathname.match(/^\/_preview\/([a-z-]+)$/)?.[1]
  if (named) return sendHtml(res, await capturePage(origin, named, user ?? previewUser, pageId), 200, user)
  const name = routes.find(([pattern]) => pattern.test(pathname))?.[1]
  if (name && !user && !['forgot', 'download'].includes(name)) return redirect(res, '/?mode=login&returnUrl=' + encodeURIComponent(pathname))
  const listed = name === 'item' || name === 'bundle'
  const missing = noRecords.has(name) || (listed && await findItem(name === 'item' ? 'Asset' : 'Bundle', Number(pageId)).then(item => !item, () => false)) || (/^\/users\/\d+\//.test(pathname) && !get('SELECT 1 FROM users WHERE id = ?', Number(pageId)))
    || (name === 'community' && !get('SELECT 1 FROM communities WHERE id = ?', Number(pageId)))
  if (name && !missing) return sendHtml(res, await capturePage(origin, name, user ?? previewUser, pageId, !!user), 200, user)
  return sendHtml(res, await capturePage(origin, user ? 'notfound' : 'notfound-anon', user ?? previewUser, pageId), 404, user)
}

export const handle = (origin, req, res) => route(origin, req, res).catch(err => {
  const missing = err.code === 'ENOENT' || err instanceof URIError
  const status = err instanceof ApiError ? err.status : missing ? 404 : 500
  if (status === 500) console.error(req.url, err)
  if (res.headersSent) return res.end()
  sendJson(res, { errors: [{ code: err instanceof ApiError ? err.code : 0, message: err instanceof ApiError ? err.message : missing ? 'Not found.' : 'Something went wrong. Try again.' }] }, status, err.headers)
})
