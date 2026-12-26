import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

// RONOVI_TEST_WORKER=1 runs the same tests against the Cloudflare build.
const worker = !!process.env.RONOVI_TEST_WORKER, ownerPassword = 'owner password for tests'
const renderKey = 'k'.repeat(64)
const PORT = worker ? 5093 : 5091, DISCORD_PORT = PORT + 1
const origin = `http://localhost:${PORT}`
const data = mkdtempSync(path.join(tmpdir(), 'ronovi-test-'))
let server, fake
let discordUser = { id: '100', username: 'wumpus' }
let tokenError
const challenges = new Map(), messages = []

const hat = { id: 500, itemType: 'Asset', assetType: 8, name: 'Test Hat', creatorName: 'Maker', creatorTargetId: 1, price: 40, lowestPrice: 40, itemStatus: [], itemRestrictions: [], favoriteCount: 3, taxonomy: [{ taxonomyId: 'hats' }] }
const stock = {
  'Asset/500': hat,
  'Asset/501': { ...hat, id: 501, name: 'Rare Hat', price: 7, lowestPrice: 900, lowestResalePrice: 900, hasResellers: true, isOffSale: true, itemRestrictions: ['Limited'] },
  'Asset/502': { ...hat, id: 502, name: 'Old Hat', isOffSale: true },
  'Bundle/500': { ...hat, itemType: 'Bundle', assetType: undefined, bundleType: 1, name: 'Test Bundle', price: 0, lowestPrice: 0, bundledItems: [{ id: 600, name: 'Test Arm', type: 'Asset', assetType: 29 }, { id: 601, name: 'Look', type: 'UserOutfit' }] },
}
const searches = []
let robloxDown = false
async function roblox(req, res) {
  const url = new URL(req.url, 'http://roblox')
  if (robloxDown) return res.writeHead(429).end()
  if (url.pathname === '/v1/batch') {
    let text = ''
    for await (const chunk of req) text += chunk
    return res.end(JSON.stringify({ data: JSON.parse(text).map(({ requestId, targetId }) => ({ requestId, targetId, state: 'Completed', imageUrl: targetId === 501 ? 'https://elsewhere.test/x' : `https://tr.rbxcdn.com/picture-${targetId}/150/150/Hat/Png` })) }))
  }
  if (url.pathname === '/v2/search/items/details') {
    searches.push(url.search)
    return res.end(JSON.stringify({ keyword: null, previousPageCursor: null, nextPageCursor: 'more', data: Object.values(stock) }))
  }
  const found = stock[`${url.searchParams.get('itemType')}/${url.pathname.match(/items\/(\d+)\/details/)?.[1]}`]
  res.writeHead(found ? 200 : 404).end(JSON.stringify(found ?? {}))
}

before(async () => {
  fake = http.createServer(async (req, res) => {
    if (req.url === '/api/oauth2/token') {
      if (tokenError) return res.writeHead(tokenError[0]).end(tokenError[1])
      let text = ''
      for await (const chunk of req) text += chunk
      const form = new URLSearchParams(text)
      const proof = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
      res.writeHead(challenges.get(form.get('code')) === proof && /^DiscordBot \(/.test(req.headers['user-agent']) ? 200 : 400)
      return res.end(JSON.stringify({ access_token: 'token' }))
    }
    if (/^\/v[12]\/(catalog|search|batch)/.test(req.url)) return roblox(req, res)
    if (req.url.endsWith('/messages')) {
      let text = ''
      for await (const chunk of req) text += chunk
      messages.push(JSON.parse(text).content)
    }
    res.end(JSON.stringify(discordUser))
  }).listen(DISCORD_PORT, 'localhost')
  const settings = { DISCORD_CLIENT_ID: 'test-client', DISCORD_CLIENT_SECRET: '', DISCORD_BOT_TOKEN: 'test-token', DISCORD_BASE_URL: `http://localhost:${DISCORD_PORT}`, ROBLOX_BASE_URL: `http://localhost:${DISCORD_PORT}`, RENDER_KEY: renderKey }
  const root = path.join(import.meta.dirname, '..')
  const command = worker
    ? [path.join(root, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--port', PORT, '--ip', 'localhost', '--persist-to', data, '--show-interactive-dev-session=false',
        ...Object.entries({ ...settings, RONOVI_OWNER_PASSWORD: ownerPassword, SITE_LOCK: 'off' }).flatMap(([name, value]) => ['--var', `${name}:${value}`])]
    : [path.join(import.meta.dirname, 'preview.mjs')]
  server = spawn(process.execPath, command, { cwd: root, env: { ...process.env, PORT, RONOVI_DATA: data, ...settings }, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((done, fail) => {
    server.stdout.on('data', chunk => /Rovix: http|Ready on/.test(String(chunk)) && done())
    server.on('exit', code => fail(new Error(`server exited with ${code}`)))
  })
})
after(async () => {
  fake.close()
  const gone = new Promise(done => server.on('exit', done))
  server.kill()
  await gone
  rmSync(data, { recursive: true, force: true })
})

class Browser {
  jar = new Map()
  csrf = ''
  async request(url, options = {}) {
    const res = await fetch(new URL(url, origin), { redirect: 'manual', ...options, headers: { cookie: [...this.jar].map(c => c.join('=')).join('; '), ...options.headers } })
    for (const line of res.headers.getSetCookie()) {
      const [, name, value] = line.match(/^([^=]+)=([^;]*)/)
      value ? this.jar.set(name, value) : this.jar.delete(name)
    }
    return res
  }
  async post(url, body = {}, extra = {}) {
    const send = () => this.request(url, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-csrf-token': this.csrf, ...extra } })
    let res = await send()
    if (res.status === 403 && res.headers.get('x-csrf-token')) { this.csrf = res.headers.get('x-csrf-token'); res = await send() }
    return { status: res.status, ...await res.json() }
  }
  async upload(url, body) {
    await this.post('/api/ronovi/settings/mode', { mode: 'dark' })
    const res = await this.request(url, { method: 'POST', body, headers: { 'content-type': 'application/octet-stream', 'x-csrf-token': this.csrf } })
    return { status: res.status, ...await res.json() }
  }
  set(name, body) { return this.post(`/api/ronovi/settings/${name}`, body) }
  settings() { return this.json('/api/ronovi/settings') }
  login(name, password = 'correct horse') { return this.post('/v2/login', { cvalue: name, password }) }
  code(code, trust = false) {
    return this.post('/v2/login', {}, { 'rblx-challenge-type': 'twostepverification', 'rblx-challenge-metadata': Buffer.from(JSON.stringify({ code, trust })).toString('base64') })
  }
  async json(url) { return (await this.request(url)).json() }
  async discord(start, account) {
    discordUser = account
    const authorize = new URL((await this.request(start)).headers.get('location'))
    assert.equal(authorize.searchParams.get('scope'), 'identify')
    challenges.set('code', authorize.searchParams.get('code_challenge'))
    return (await this.request(`/auth/discord/callback?code=code&state=${authorize.searchParams.get('state')}`)).headers.get('location')
  }
}
const form = (username, extra) => ({ username, password: 'correct horse', birthday: '2004-05-06', ...extra })
async function player(name, discordId) {
  const browser = new Browser()
  await browser.discord('/auth/discord/signup', { id: discordId, username: name.toLowerCase() })
  const made = await browser.post('/v1/signup', form(name))
  assert.equal(made.status, 200)
  return { browser, id: made.userId }
}
async function owner() {
  const password = worker ? ownerPassword : readFileSync(path.join(data, 'first-login.txt'), 'utf8').match(/Password: (.+)/)[1]
  const browser = new Browser()
  assert.equal((await browser.post('/v2/login', { ctype: 'Username', cvalue: 'rovix', password })).status, 200)
  return browser
}

test('sign-up needs a verified Discord account and ignores a staff flag', async () => {
  assert.match((await new Browser().post('/v1/signup', form('NoDiscord'))).errors[0].message, /Verify with Discord/)
  const browser = new Browser()
  assert.equal(await browser.discord('/auth/discord/login', { id: '1', username: 'one' }), '/?mode=signup&discord=new')
  assert.equal((await browser.json('/api/ronovi/discord')).pending, 'one')
  assert.equal((await browser.post('/v1/signup', form('PlayerOne', { isStaff: true }))).status, 200)
  assert.equal((await browser.json('/api/ronovi/discord')).linked, 'one')
  assert.equal((await browser.request('/api/staff/overview')).status, 403)
})

test('a linked Discord account logs in, and forged or reused state is refused', async () => {
  await player('PlayerTwo', '2')
  const browser = new Browser()
  assert.equal(await browser.discord('/auth/discord/login', { id: '2', username: 'renamed' }), '/home')
  assert.equal((await browser.json('/api/ronovi/discord')).linked, 'renamed')
  const other = new Browser()
  await other.request('/auth/discord/login')
  assert.match((await other.request('/auth/discord/callback?code=code&state=forged')).headers.get('location'), /discord=expired/)
  assert.match((await other.request('/auth/discord/callback?code=code&state=')).headers.get('location'), /discord=expired/)
})

test('a refused Discord sign-in says why', async () => {
  const errors = { secret: [401, '{"error":"invalid_client"}'], failed: [400, '{"error":"invalid_grant"}'], busy: [429, 'slow down'] }
  try {
    for (const [notice, error] of Object.entries(errors)) {
      tokenError = error
      assert.equal(await new Browser().discord('/auth/discord/login', { id: '2', username: 'two' }), '/?mode=login&discord=' + notice)
    }
  } finally { tokenError = undefined }
})

test('linking works once per Discord account and only returns to local pages', async () => {
  const staff = await owner()
  await player('PlayerThree', '3')
  assert.equal(await staff.discord('/auth/discord/link', { id: '3', username: 'three' }), '/my/account?discord=taken')
  assert.equal(await staff.discord('/auth/discord?return=//evil.example', { id: '4', username: 'four' }), '/my/account?discord=linked')
  assert.equal((await staff.json('/api/ronovi/discord')).linked, 'four')
})

test('staff actions change the player and are recorded', async () => {
  const staff = await owner()
  const { browser, id } = await player('PlayerFive', '5')
  const act = (name, body) => staff.post(`/api/staff/players/${id}/${name}`, body)
  assert.equal((await act('credits', { amount: '500', reason: 'Prize' })).status, 200)
  assert.equal((await browser.json(`/_h/economy/v1/users/${id}/currency`)).robux, 500)
  const { data: [entry] } = await browser.json(`/_h/apis/transaction-records/v1/users/${id}/transactions?transactionType=CsAdjustment`)
  assert.deepEqual([entry.currency.amount, entry.details.name], [500, 'Prize'])
  assert.equal((await browser.json(`/_h/apis/transaction-records/v1/users/${id}/transaction-totals?timeFrame=Day`)).incomingRobuxTotal, 500)
  assert.equal((await act('credits', { amount: '-501', reason: 'x' })).status, 400)
  assert.equal((await act('credits', { amount: '1.5', reason: 'x' })).status, 400)
  assert.equal((await act('rename', { username: 'playertwo' })).status, 400)
  assert.equal((await act('verified', { on: true })).status, 200)
  assert.equal((await act('moderate', { kind: 'Ban', days: '2', reason: 'Testing' })).status, 200)
  assert.equal((await browser.request('/home')).status, 302)
  assert.match((await new Browser().post('/v2/login', { cvalue: 'PlayerFive', password: 'correct horse' })).errors[0].message, /banned until .* Testing/)
  assert.match(await new Browser().discord('/auth/discord/login', { id: '5', username: 'five' }), /discord=banned/)
  assert.equal((await act('lift-ban')).status, 200)
  assert.equal((await new Browser().post('/v2/login', { cvalue: 'PlayerFive', password: 'correct horse' })).status, 200)
  const { activity } = await staff.json('/api/staff/activity')
  assert.deepEqual(activity.slice(0, 4).map(a => a.action), ['lift ban', 'ban', 'verified badge', 'credits'])
  assert.equal((await staff.json('/api/staff/players?q=%25')).players.length, 0)
})

test('players and signed-out visitors cannot use staff operations', async () => {
  const { browser, id } = await player('PlayerSix', '6')
  for (const visitor of [browser, new Browser()]) {
    assert.equal((await visitor.post(`/api/staff/players/${id}/staff`, { on: true })).status, 403)
    assert.equal((await visitor.request('/api/staff/players')).status, 403)
  }
  assert.equal((await browser.request('/staff')).status, 404)
})

test('requests without the token, from other sites or other hosts are refused', async () => {
  const staff = await owner()
  assert.equal((await staff.request('/api/staff/players/1/verified', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status, 403)
  await staff.post('/api/staff/players/1/verified', { on: true })
  const headers = { 'content-type': 'application/json', 'x-csrf-token': staff.csrf, origin: 'https://evil.example' }
  assert.equal((await staff.request('/api/staff/players/1/verified', { method: 'POST', body: '{}', headers })).status, 403)
  // Cloudflare only routes the site's own domains to the worker.
  if (worker) return
  const status = await new Promise(done => http.get({ port: PORT, host: 'localhost', headers: { host: 'evil.example' } }, res => { res.resume(); done(res.statusCode) }))
  assert.equal(status, 421)
})

test('login is limited and files outside the site are not served', async () => {
  const results = await Promise.all(Array.from({ length: 14 }, () => new Browser().post('/v2/login', { cvalue: 'nobody', password: 'wrong' })))
  assert.equal(results.filter(r => r.status === 429).length, 4)
  for (const file of ['/..%2f..%2fdev%2fserver.test.mjs', '/%2e%2e%2fdata%2ffirst-login.txt', '/..%5cdb.mjs',
    '/_private/captures/manifest.json', '/x/..%2f_private/captures/manifest.json', '/%5fprivate/captures/home/page.html'])
    assert.equal((await new Browser().request(file)).status, 404)
})

test('player search finds partial names and treats wildcards as text', async () => {
  const { browser, id } = await player('FindMe_1', '20')
  const search = async text => (await browser.json('/_h/apis/search-api/omni-search?verticalType=user&searchQuery=' + encodeURIComponent(text))).searchResults[0]?.contents ?? []
  assert.deepEqual((await search('findme')).map(u => u.contentId), [id])
  assert.equal((await search('%')).length, 0)
  assert.equal((await search('nobodyhere')).length, 0)
  assert.equal('discordName' in (await search('findme'))[0], false)
})

test('friend requests, follows, bio and display name', async () => {
  const a = await player('FriendA', '21'), b = await player('FriendB', '22'), c = await player('FriendC', '23')
  const act = (from, to, name) => from.browser.post(`/_h/friends/v1/users/${to.id}/${name}`)
  const status = async (from, to) => (await from.browser.json(`/_h/friends/v1/users/${from.id}/friends/statuses?userIds=${to.id}`)).data[0].status
  assert.equal((await act(a, a, 'request-friendship')).status, 400)
  assert.equal((await act(b, a, 'accept-friend-request')).status, 400)
  assert.equal((await act(a, b, 'request-friendship')).success, true)
  assert.equal(await status(a, b), 'RequestSent')
  assert.equal((await b.browser.json('/_h/friends/v1/user/friend-requests/count')).count, 1)
  assert.equal((await act(c, a, 'accept-friend-request')).status, 400)
  assert.equal((await act(b, a, 'accept-friend-request')).success, true)
  assert.equal(await status(a, b), 'Friends')
  assert.deepEqual((await a.browser.json(`/_h/friends/v1/users/${a.id}/friends/find`)).PageItems, [{ id: b.id }])
  await act(a, b, 'unfriend')
  assert.equal(await status(b, a), 'NotFriends')
  await act(a, b, 'follow')
  assert.equal((await b.browser.json(`/_h/friends/v1/users/${b.id}/followers/count`)).count, 1)
  assert.equal((await new Browser().post(`/_h/friends/v1/users/${b.id}/follow`)).status, 401)

  await a.browser.post('/_h/users/v1/description', { description: 'Hello <b>there</b>' })
  assert.equal((await b.browser.json(`/_h/users/v1/users/${a.id}`)).description, 'Hello <b>there</b>')
  const rename = (browser, id, newDisplayName) => browser.request(`/_h/users/v1/users/${id}/display-names`, { method: 'PATCH', body: JSON.stringify({ newDisplayName }), headers: { 'content-type': 'application/json', 'x-csrf-token': browser.csrf } })
  assert.equal((await rename(a.browser, a.id, 'New Name')).status, 200)
  assert.equal((await rename(a.browser, b.id, 'Hijacked')).status, 403)
  assert.equal((await rename(a.browser, a.id, '<script>')).status, 400)
})

function appCode(key, offset = 0) {
  const bits = [...key].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset))
  const digest = createHmac('sha1', Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)))).update(counter).digest()
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0')
}
const password = 'correct horse'

test('authenticator codes are required, work once, and a trusted device skips them', async () => {
  const { browser } = await player('AppUser', '30')
  assert.equal((await browser.set('two-step/app', { password: 'wrong' })).status, 400)
  const { key } = await browser.set('two-step/app', { password })
  assert.equal((await browser.settings()).twoStep, 'none')
  const used = appCode(key)
  assert.equal((await browser.set('two-step/app/confirm', { code: used })).status, 200)
  assert.equal(JSON.stringify(await browser.settings()).includes(key), false)

  const other = new Browser()
  assert.equal((await other.login('AppUser')).status, 403)
  assert.equal((await other.request('/home')).status, 302)
  assert.equal((await other.code(used)).status, 400)
  assert.equal((await other.code(appCode(key, 1), true)).status, 200)
  assert.equal((await other.request('/home')).status, 200)
  assert.equal((await other.post('/_h/auth/v2/logout')).status, 200)
  assert.equal((await other.request('/home')).status, 302)
  assert.equal((await other.login('AppUser')).status, 200)

  assert.match(await new Browser().discord('/auth/discord/login', { id: '30', username: 'app' }), /code=app/)
  assert.equal((await new Browser().code('123456')).status, 400)
  assert.equal((await browser.settings()).trusted.length, 1)
  assert.equal((await browser.set('two-step/off', { password })).status, 200)
  assert.equal((await browser.settings()).trusted.length, 0)
  assert.equal((await new Browser().login('AppUser')).status, 200)
})

test('Discord codes are sent, checked and lock the linked account', async () => {
  const { browser } = await player('DmUser', '31')
  assert.equal((await browser.set('two-step/discord', { password })).status, 200)
  const sent = () => messages.at(-1).match(/\d{6}/)[0]
  assert.equal((await browser.set('two-step/discord/confirm', { code: sent() })).status, 200)
  const other = new Browser()
  assert.equal((await other.login('DmUser')).status, 403)
  const code = sent()
  assert.equal((await other.code(code === '000000' ? '000001' : '000000')).status, 400)
  assert.equal((await other.code(code)).status, 200)
  assert.match(await browser.discord('/auth/discord/link', { id: '32', username: 'new' }), /discord=locked/)
})

test('changing the password logs out other devices', async () => {
  const { browser } = await player('PassUser', '33')
  const other = new Browser()
  await other.login('PassUser')
  assert.equal((await browser.settings()).sessions.length, 2)
  assert.equal((await browser.set('password', { password: 'wrong', newPassword: 'another long one' })).status, 400)
  assert.equal((await browser.set('password', { password, newPassword: 'short' })).status, 400)
  assert.equal((await browser.set('password', { password, newPassword: 'another long one' })).status, 200)
  assert.equal((await other.request('/home')).status, 302)
  assert.equal((await browser.request('/home')).status, 200)
  assert.match((await new Browser().login('PassUser')).errors[0].message, /incorrect/i)
  assert.equal((await new Browser().login('PassUser', 'another long one')).status, 200)
  assert.ok((await browser.settings()).events.some(e => e.event === 'Password changed'))
})

test('donator tiers pay once and unlock their perks', async () => {
  const staff = await owner(), { browser, id } = await player('TierUser', '34')
  const tier = value => staff.post(`/api/staff/players/${id}/tier`, { tier: value })
  assert.equal((await browser.post(`/api/staff/players/${id}/tier`, { tier: 6 })).status, 403)
  assert.equal((await browser.set('font', { font: 'Serif' })).status, 403)
  assert.equal((await browser.set('username/add', { username: 'SpareName' })).status, 400)
  assert.equal((await browser.set('username', { username: 'q', password })).status, 400)
  assert.equal((await tier('7')).status, 400)
  for (const value of ['5', '0', '5']) assert.equal((await tier(value)).status, 200)
  assert.equal((await browser.settings()).credits, 4000)
  assert.equal((await browser.set('font', { font: 'Serif' })).status, 200)
  assert.equal((await browser.set('username/add', { username: 'q' })).status, 200)
  assert.equal((await browser.set('username/switch', { username: 'q' })).status, 200)
  assert.match((await new Browser().post('/v1/signup', form('TierUser'))).errors[0].message, /./)
  const rival = await player('Rival', '35')
  assert.equal((await rival.browser.set('username', { username: 'tieruser', password })).status, 400)
  assert.equal((await rival.browser.set('username/switch', { username: 'TierUser' })).status, 404)
  const profile = () => rival.browser.json(`/api/ronovi/profile/${id}`)
  assert.deepEqual([(await profile()).font, (await profile()).badges.map(b => b.name), (await profile()).discord], ['Serif', ['Insane Donator'], null])
  await browser.set('badge', { id: 'donator', on: false })
  await browser.set('show-discord', { on: true })
  assert.deepEqual([(await profile()).badges, (await profile()).discord], [[], { name: 'tieruser', picture: null }])
})

test('username changes, themes and friend request privacy', async () => {
  const { browser } = await player('OldName', '36'), rival = await player('Asker', '37')
  const { id } = await browser.settings()
  assert.equal((await browser.set('username', { username: 'asker', password })).status, 400)
  assert.equal((await browser.set('username', { username: 'NewName', password })).status, 200)
  assert.equal((await browser.set('username', { username: 'Another', password })).status, 400)
  assert.equal((await browser.set('theme', { theme: '"><script>' })).status, 400)
  await browser.set('theme', { theme: 'nitro-frost' })
  await browser.set('mode', { mode: 'dark' })
  assert.match(await (await browser.request('/home')).text(), /<body[^>]*theme-nitro-frost color-mode-dark dark-theme/)
  await browser.set('friend-requests', { on: false })
  assert.equal((await rival.browser.post(`/_h/friends/v1/users/${id}/request-friendship`)).status, 400)
  assert.equal((await new Browser().request('/api/ronovi/settings')).status, 401)
  assert.equal((await browser.set('constructor', {})).status, 404)
})

test('the menu can log out', async () => {
  const { browser } = await player('LeavingPlayer', '77')
  // The page asks for this before it logs out, and stops if it fails.
  assert.equal((await browser.request('/_h/auth/v2/metadata')).status, 200)
  assert.equal((await browser.post('/_h/auth/v2/logout')).status, 200)
  assert.equal((await browser.request('/home')).status, 302)
})

test('every captured page and the staff page render', async () => {
  const staff = await owner()
  for (const [name, link] of (await (await staff.request('/_preview')).text()).matchAll(/href="(\/_preview\/[^"]+)"/g)) {
    // Listed in the manifest, but its capture isn't in the repository.
    if (link.endsWith('/not-approved')) continue
    const res = await staff.request(link)
    const html = await res.text()
    assert.equal(res.status, 200, name)
    assert.match(html, /\/brand\/shim\.js/, name)
    assert.doesNotMatch(html, /\[\[RBX:/, name)
  }
  assert.equal((await staff.request('/staff')).status, 200)
  for (const file of ['/brand/favicon.png', '/brand/brand.js', '/staff/staff.css', '/staff/fonts/inter-latin.woff2'])
    assert.equal((await staff.request(file)).status, 200, file)
  assert.match(await (await new Browser().request('/')).text(), /Log in/)
})

test('the marketplace sells Roblox items for credits', async () => {
  const { browser, id } = await player('Shopper', '900')
  const staff = await owner()
  const buy = (item, expectedPrice, itemType) => browser.post(`/_h/economy/v1/purchases/products/${item}`, { expectedPrice, itemType })
  const credits = async () => (await browser.json(`/_h/economy/v1/users/${id}/currency`)).robux

  const list = '/_h/catalog/v2/search/items/details?keyword=hat&limit=30&secret=1'
  assert.equal((await new Browser().request(list)).status, 401)
  const found = await browser.json(list)
  assert.deepEqual(found.data.map(item => item.price), [40, 900, null, 0])
  assert.ok(found.data.every(item => item.creatorTargetId === 0))
  await browser.json(list)
  assert.deepEqual(searches, ['?keyword=hat&limit=30'])

  assert.equal((await buy(500, 40)).reason, 'InsufficientFunds')
  assert.equal((await staff.post(`/api/staff/players/${id}/credits`, { amount: '100', reason: 'Gift' })).status, 200)
  assert.equal((await buy(500, 1)).reason, 'PriceChanged')
  assert.equal((await buy(502, 40)).reason, 'NotForSale')
  assert.equal((await browser.post('/_h/economy/v1/purchases/products/999', { expectedPrice: 0 })).status, 404)
  const both = await Promise.all([buy(500, 40), buy(500, 40)])
  assert.deepEqual(both.map(result => result.purchased).sort(), [false, true])
  assert.equal(await credits(), 60)
  assert.equal((await buy(500, 0, 'Bundle')).purchased, true)
  assert.equal(await credits(), 60)

  assert.deepEqual((await browser.json(`/_h/inventory/v2/users/${id}/inventory/8?limit=10`)).data.map(item => item.name), ['Test Hat'])
  assert.deepEqual((await browser.json(`/_h/inventory/v2/users/${id}/inventory/29`)).data.map(item => item.name), ['Test Arm'])
  assert.deepEqual((await browser.json(`/_h/catalog/v1/users/${id}/bundles/BodyParts`)).data.map(item => item.name), ['Test Bundle'])
  assert.equal(await browser.json(`/_h/inventory/v1/users/${id}/items/asset/500/is-owned`), true)
  assert.equal(await browser.json(`/_h/inventory/v1/users/${id}/items/asset/501/is-owned`), false)
  const records = `/_h/apis/transaction-records/v1/users/${id}`
  assert.deepEqual((await browser.json(`${records}/transactions?transactionType=Purchase`)).data.map(t => [t.details.name, t.currency.amount]), [['Test Hat', -40]])
  assert.equal((await browser.json(`${records}/transaction-totals?timeFrame=Day`)).purchasesTotal, -40)

  const favorite = `/_h/catalog/v1/favorites/users/${id}/assets/500/favorite`
  await browser.post(favorite)
  assert.equal((await browser.json(favorite)).assetId, 500)
  assert.equal((await browser.post(favorite.replace(`users/${id}`, 'users/1'))).status, 403)

  assert.equal((await browser.request('/catalog/500/x')).status, 200)
  assert.equal((await browser.request('/catalog/999/x')).status, 404)
  const pictures = await browser.json('/_h/thumbnails/v1/assets?assetIds=500,501&size=150x150')
  assert.deepEqual(pictures.data.map(picture => picture.imageUrl), ['/cdn/tr/picture-500/150/150/Hat/Png', '/brand/placeholder-square.png'])

  robloxDown = true
  try {
    assert.equal((await browser.request('/_h/catalog/v2/search/items/details?keyword=new')).status, 503)
    assert.equal((await browser.json(list)).data.length, 4)
  } finally { robloxDown = false }
})

test('players dress their avatar with items they own', async () => {
  const { browser, id } = await player('Dresser', '901')
  const staff = await owner()
  await staff.post(`/api/staff/players/${id}/credits`, { amount: '1000', reason: 'Gift' })
  for (const [item, price, itemType] of [[500, 40], [500, 0, 'Bundle']]) assert.equal((await browser.post(`/_h/economy/v1/purchases/products/${item}`, { expectedPrice: price, itemType })).purchased, true)
  const { colors, owned } = await browser.json('/api/ronovi/avatar')
  assert.deepEqual(owned.map(item => item.id).sort(), [500, 600])
  assert.equal((await browser.post('/api/ronovi/avatar', { colors: { ...colors, head: '#ff0000' }, worn: [500, 600] })).status, 200)
  const shown = await staff.json(`/api/ronovi/avatar/${id}`)
  assert.deepEqual([shown.colors.head, shown.worn.map(item => item.name), shown.owned], ['#ff0000', ['Test Hat', 'Test Arm'], undefined])

  assert.equal((await browser.post('/api/ronovi/avatar', { colors, worn: [501] })).status, 400)
  assert.equal((await browser.post('/api/ronovi/avatar', { colors: { ...colors, head: 'red"/>' }, worn: [] })).status, 400)

  const { outfits: [outfit] } = await browser.post('/api/ronovi/avatar/outfits', { name: 'Red' })
  await browser.post('/api/ronovi/avatar', { colors, worn: [] })
  assert.equal((await staff.post(`/api/ronovi/avatar/outfits/${outfit.id}/wear`, {})).status, 404)
  assert.equal((await browser.post(`/api/ronovi/avatar/outfits/${outfit.id}/wear`, {})).colors.head, '#ff0000')
  assert.equal((await browser.json(`/api/ronovi/avatar/${id}`)).worn.length, 2)
  assert.equal((await new Browser().request(`/api/ronovi/avatar/${id}`)).status, 401)
})

const render = async (path, body = {}, key = renderKey) => {
  const res = await fetch(`${origin}/api/render/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body) })
  return { status: res.status, ...await res.json() }
}

test('avatars are drawn by the render program', async () => {
  const { browser, id } = await player('Drawn', '902')
  const look = await browser.json('/api/ronovi/avatar')
  assert.equal(look.picture.waiting, true)
  assert.deepEqual([look.colors.head, look.colors.torso, look.colors.leftLeg], ['#f5cd30', '#0d69ac', '#a4bd47'])
  const saved = await browser.post('/api/ronovi/avatar', { colors: { ...look.colors, torso: '#123456' }, worn: [] })
  assert.equal(saved.picture.url, null)
  assert.equal((await browser.json(`/_h/thumbnails/v1/users/avatar-headshot?userIds=${id}`)).data[0].state, 'Pending')

  assert.equal((await render('next', {}, 'wrong')).status, 401)
  let job
  do job = (await render('next')).job; while (job && job.colors.torso !== '#123456')
  assert.deepEqual([job.colors.head, job.items], [look.colors.head, []])
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  assert.equal((await render('done', { id: job.id, body: '<svg>', head: png })).status, 400)
  assert.equal((await render('done', { id: job.id, body: png, head: png, missing: [7] })).status, 200)
  // A program that can suddenly get more items draws unfinished avatars again.
  do job = (await render('next', { again: true })).job; while (job && job.colors.torso !== '#123456')
  assert.ok(job)
  assert.equal((await render('done', { id: job.id, body: png, head: png, missing: [7] })).status, 200)

  const { picture } = await browser.json('/api/ronovi/avatar')
  assert.deepEqual([picture.waiting, picture.missing], [false, [7]])
  const shown = await browser.request(picture.url)
  assert.deepEqual([shown.status, shown.headers.get('content-type')], [200, 'image/png'])
  assert.equal(Buffer.from(await shown.arrayBuffer()).toString('base64'), png)
  assert.match((await browser.json(`/_h/thumbnails/v1/users/avatar-headshot?userIds=${id}`)).data[0].imageUrl, /-head\.png\?\d+$/)

  // Until the next look is drawn, everyone keeps seeing this one, and the editor's request waits for the new picture.
  const next = await browser.post('/api/ronovi/avatar', { colors: { ...look.colors, torso: '#654321' }, worn: [] })
  assert.deepEqual([next.picture.waiting, next.picture.url], [true, picture.url])
  const waiting = browser.json('/api/ronovi/avatar/picture')
  do job = (await render('next', { version: 2 })).job; while (job.colors.torso !== '#654321')
  await render('done', { id: job.id, body: png, head: png, missing: [] })
  const drawn = (await waiting).picture
  assert.deepEqual([drawn.waiting, drawn.url === picture.url], [false, false])

  const spin = browser.json(`/api/ronovi/avatar/${id}/spin`)
  do job = (await render('next', { version: 2 })).job; while (!job.frames)
  assert.equal((await render('done', { id: job.id, frames: [png] })).status, 400)
  await render('done', { id: job.id, frames: Array(job.frames).fill(png) })
  const frames = await browser.json((await spin).url)
  assert.deepEqual([frames.length, frames[0]], [24, png])
})

test('everyone joins the site community, and players run their own', async () => {
  const api = '/api/ronovi/communities'
  const one = await player('ClubOne', '905'), two = await player('ClubTwo', '906'), staff = await owner()
  const { mine: [site] } = await one.browser.json(api)
  assert.deepEqual([site.name, site.verified, site.role], ['Rovix Community', true, 'Member'])
  assert.equal((await one.browser.post(`${api}/${site.id}/announce`, { text: 'x' })).status, 403)

  const { id } = await one.browser.post(api, { name: 'Test Club', description: 'Hi' })
  assert.equal((await two.browser.post(api, { name: 'test club' })).status, 400)
  assert.equal((await two.browser.post(`${api}/${id}/post`, { text: 'Hello' })).status, 403)
  await two.browser.post(`${api}/${id}/join`, {})
  assert.equal((await two.browser.post(`${api}/${id}/post`, { text: 'Hello' })).status, 200)
  const { posts: [post], members } = await one.browser.json(`${api}/${id}`)
  assert.deepEqual([post.text, post.author.username, members], ['Hello', 'ClubTwo', 2])
  assert.equal((await two.browser.post(`${api}/${id}/edit`, { name: 'Mine now' })).status, 403)
  assert.equal((await one.browser.post(`${api}/${id}/remove`, { id: two.id })).status, 200)
  assert.equal((await one.browser.request(`/communities/${id}`)).status, 200)
  assert.equal((await one.browser.post('/api/staff/communities/delete', { id, reason: 'x' })).status, 403)
  assert.equal((await staff.post('/api/staff/communities/delete', { id: site.id, reason: 'x' })).status, 400)
  assert.equal((await staff.post('/api/staff/communities/delete', { id, reason: 'Test' })).status, 200)
  assert.equal((await one.browser.request(`/communities/${id}`)).status, 404)
})

test('backgrounds take pictures from everyone and videos from staff', async () => {
  const { browser, id } = await player('Backdrop', '907'), staff = await owner()
  const upload = (who, bytes) => who.upload('/api/ronovi/settings/background', bytes)
  const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(1.5 * 1024 * 1024, 7)]), video = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(3000, 1)])
  assert.equal((await upload(browser, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'))).status, 400)
  assert.equal((await upload(browser, video)).status, 403)
  assert.equal((await upload(browser, gif)).status, 200)
  const { background } = await staff.json(`/api/ronovi/profile/${id}`)
  const whole = await browser.request(background.url)
  assert.equal(whole.headers.get('content-type'), 'image/gif')
  assert.ok(Buffer.from(await whole.arrayBuffer()).equals(gif))
  const part = await browser.request(background.url, { headers: { range: 'bytes=1048570-1048585' } })
  assert.deepEqual([part.status, part.headers.get('content-range'), (await part.arrayBuffer()).byteLength], [206, `bytes 1048570-1048585/${gif.length}`, 16])
  assert.equal((await upload(staff, video)).background.video, true)
  await staff.post(`/api/staff/players/${id}/remove-background`, {})
  assert.equal((await browser.request(background.url)).status, 404)
})

test('profile decorations are saved, shown and checked', async () => {
  const { browser, id } = await player('Decorated', '950'), staff = await owner()
  const { FRAMES, PLATES, EFFECTS } = await import('./public/brand/decorations.js')
  const save = body => browser.post('/api/ronovi/settings/decorations', body)
  const seen = async () => { const { frame, plate, effect } = await staff.json(`/api/ronovi/profile/${id}`); return [frame, plate, effect].map(item => item?.id ?? null) }
  const chosen = { frame: FRAMES[0][0], plate: PLATES[0][0], effect: EFFECTS[0][0] }
  assert.deepEqual(await seen(), [null, null, null])
  assert.equal((await save(chosen)).status, 200)
  assert.deepEqual(await seen(), Object.values(chosen))
  assert.equal((await save({ ...chosen, frame: '../../secret' })).status, 400)
  assert.equal((await save({ ...chosen, plate: { toString: 'x' } })).status, 400)
  assert.deepEqual(await seen(), Object.values(chosen))
  const page = await (await browser.request('/home')).text()
  assert.ok(page.includes(`/cdn/discord/still/${chosen.frame}.png`) && page.includes(`nameplates/${chosen.plate}/asset.webm`))
  assert.equal((await save({ frame: chosen.frame })).status, 200)
  assert.deepEqual(await seen(), [chosen.frame, null, null])
  for (const list of [FRAMES, PLATES, EFFECTS]) assert.equal(new Set(list.map(entry => entry[0])).size, list.length)
})

test('profiles, friends, preferences and the site settings of staff', async () => {
  const { browser, id } = await player('Fresh', '908'), staff = await owner()
  await browser.post('/api/ronovi/profile/status', { status: ' Hey  there ' })
  await browser.post('/api/ronovi/settings/about', { about: 'About me' })
  const seen = await staff.json(`/api/ronovi/profile/${id}`)
  assert.deepEqual([seen.status, seen.about, seen.online, seen.own, seen.friendship, seen.communities.length], ['Hey there', 'About me', true, false, 'NotFriends', 1])
  await staff.post(`/_h/friends/v1/users/${id}/request-friendship`, {})
  assert.equal((await browser.json('/api/ronovi/friends?list=requests')).people[0].username, 'Rovix')
  assert.equal((await staff.request(`/api/ronovi/friends?id=${id}&list=requests`)).status, 404)

  assert.equal((await browser.post('/api/ronovi/settings/preference', { name: 'icons', value: 'pixel' })).status, 400)
  await browser.post('/api/ronovi/settings/preference', { name: 'icons', value: 'filled' })
  await browser.post('/api/ronovi/settings/preference', { name: 'christmas', value: false })
  await browser.post('/api/ronovi/settings/preference', { name: 'snow', value: false })
  await staff.post('/api/staff/notice', { text: '</script><b>Hi' })
  const page = await (await browser.request('/home')).text()
  assert.match(page, /rovix-icons-filled/)
  assert.doesNotMatch(page, /christmas\/|<\/script><b>Hi/)
  await staff.post('/api/staff/notice', { text: '' })

  assert.equal((await staff.post('/api/staff/downloads', { windows: 'javascript:alert(1)' })).status, 400)
  await staff.post('/api/staff/downloads', { windows: 'https://example.com/app.exe' })
  assert.equal((await browser.json('/api/ronovi/downloads')).links.windows, 'https://example.com/app.exe')

  assert.equal((await staff.post(`/api/staff/players/${id}/give-item`, { id: 500, type: 'Asset' })).status, 200)
  assert.equal((await staff.json(`/api/staff/players/${id}`)).inventory[0].name, 'Test Hat')
  assert.equal((await browser.json(`/api/ronovi/profile/${id}/items`)).worn.length, 0)
  await staff.post(`/api/staff/players/${id}/take-item`, { id: 500, type: 'Asset' })
  await staff.post(`/api/staff/players/${id}/end-sessions`, {})
  assert.equal((await browser.request('/api/ronovi/avatar')).status, 401)
  const overview = await staff.json('/api/staff/overview')
  assert.deepEqual([overview.signups.length, overview.signups.at(-1).count], [14, overview.newToday])
})

test('answers that never need the database are sent without it', async () => {
  const { fixedAnswer } = await import('./fixed.mjs')
  const { browser } = await player('Quiet', '909')
  for (const [method, path] of [['POST', '/_h/apis/experience-signals-ingest/public/v1/events/single'], ['GET', '/_h/apis/guac-v2/v1/bundles/footer-ui'], ['GET', '/_h/locale/v1/locales']])
    assert.equal((await fixedAnswer(method, path, async () => ({}))).status, 200, path)
  for (const path of ['/home', '/api/ronovi/avatar', '/_h/economy/v1/users/1/currency', '/_h/friends/v1/user/friend-requests/count', '/staff'])
    assert.equal(await fixedAnswer('GET', path, async () => ({})), undefined, path)
  assert.deepEqual(await browser.json('/_h/trades/v1/trades/inbound/count'), { count: 0 })
})

test('messages arrive, can be sorted, and stay private', async () => {
  const mail = '/_h/privatemessages/v1/messages'
  const one = await player('MailOne', '903'), two = await player('MailTwo', '904'), staff = await owner()
  const inbox = async (browser, tab = 'inbox') => (await browser.json(`${mail}?messageTab=${tab}&pageNumber=0&pageSize=20`)).collection
  const [first] = await inbox(one.browser)
  assert.deepEqual([first.subject, first.sender.name, first.sender.hasVerifiedBadge, first.isRead], ['Welcome to Rovix!', 'Rovix', true, false])

  assert.equal((await one.browser.post('/api/staff/announcement', { subject: 'Hi', body: 'x' })).status, 403)
  assert.ok((await staff.post('/api/staff/announcement', { subject: 'News', body: '<b>Hi</b>\nall' })).sent >= 3)
  await staff.post(`/api/staff/players/${two.id}/message`, { subject: 'Just you', body: 'Hey' })
  assert.deepEqual([(await inbox(one.browser))[0].body, (await inbox(two.browser))[0].subject], ['&#60;b&#62;Hi&#60;/b&#62; <br />all', 'Just you'])
  assert.equal((await one.browser.json(`${mail}/unread/count`)).count, 2)
  assert.deepEqual((await one.browser.post(`${mail}/mark-read`, { messageIds: [first.id] })).failedMessages, [])
  assert.equal((await one.browser.json(`${mail}/unread/count`)).count, 1)
  assert.equal((await two.browser.post(`${mail}/archive`, { messageIds: [first.id] })).failedMessages.length, 1)
  await one.browser.post(`${mail}/archive`, { messageIds: [first.id] })
  assert.deepEqual((await inbox(one.browser, 'archive')).map(message => message.id), [first.id])
  assert.equal((await two.browser.request(`${mail}/${first.id}`)).status, 400)
  assert.deepEqual(await inbox(one.browser, 'sent'), [])
})

test('the lock lets nobody in without the password', async () => {
  const { lock } = await import('../cloudflare/lock.mjs')
  const env = { SITE_LOCK: 'on', SITE_PASSWORD: 'a long + odd/password=' }
  const ask = (path, options) => lock(new Request('https://site.test' + path, options), env)
  const enter = (password, headers = {}) => { const body = String(new URLSearchParams({ password })); return ask('/__gate', { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(body.length), ...headers } }) }
  for (const path of ['/', '/home', '/brand/local.js', '/cdn/js/x.js', '/api/ronovi/profile/1', '/_h/anything/v1/x']) assert.equal((await ask(path)).status, 401, path)
  assert.doesNotMatch(await (await ask('/')).text(), /rovix/i)
  assert.equal((await enter('wrong')).status, 401)
  assert.equal((await enter('')).status, 401)
  assert.equal((await enter(env.SITE_PASSWORD, { origin: 'https://other.test' })).status, 403)
  const inside = await enter(` ${env.SITE_PASSWORD}\n`)
  const cookie = inside.headers.get('set-cookie').split(';')[0]
  assert.deepEqual([inside.status, inside.headers.get('location')], [303, '/'])
  assert.equal(await ask('/home', { headers: { cookie: `other=1; ${cookie}` } }), null)
  const [name, value] = cookie.split('='), [expires, signature] = value.split('.')
  for (const bad of [`${name}=${Number(expires) + 1}.${signature}`, `${name}=1.${signature}`, `${name}=${expires}.${'0'.repeat(64)}`]) assert.equal((await ask('/home', { headers: { cookie: bad } })).status, 401)
  assert.equal((await lock(new Request('https://site.test/', { headers: { cookie } }), { ...env, SITE_PASSWORD: 'another long password' })).status, 401)
  assert.equal((await lock(new Request('https://site.test/'), { SITE_LOCK: 'on' })).status, 503)
  assert.equal((await lock(new Request('https://site.test/'), { ...env, GATE_LIMIT: { limit: async () => ({ success: false }) } })).status, 401)
  assert.equal(await lock(new Request('https://site.test/'), { SITE_LOCK: 'off' }), null)
  assert.equal(await ask('/api/render/next', { method: 'POST', headers: { authorization: 'Bearer x' } }), null)
  assert.equal((await ask('/api/render/next', { method: 'POST' })).status, 401)
})
