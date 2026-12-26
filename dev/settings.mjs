import { all, get, run, temporary, transaction } from './db.mjs'
import { ApiError, cookies, setCookie } from './http.mjs'
import { discordPicture } from './profile.mjs'
import { mediaOf, removeBackground, setBackground, uploadLimit } from './media.mjs'
import { saveDecorations } from './decorations.mjs'
import * as discord from './discord.mjs'
import * as dm from './dm.mjs'
import * as security from './security.mjs'
import { confirmPassword, hashPassword, usernameTaken, validDisplayName, validPassword, validUsername } from './accounts.mjs'
import { badgesOf, FONT_TIER, FONTS, nameFont, shortestUsername, TIERS, usernameSlots } from './donators.mjs'

const DAY = 24 * 60 * 60 * 1000
const MODES = ['light', 'dark', 'system']
const theme = (key, name, group, light, dark) => ({ key, name, group, light, dark })
const THEMES = [
  theme('default', 'Default', null, '#ffffff', '#121215'),
  theme('cosmic-dust', 'Cosmic Dust', 'Dynamic', '#cbb7fd', '#6625d0'),
  theme('polar-freeze', 'Polar Freeze', 'Dynamic', '#6cd1ed', '#065684'),
  theme('super-charge', 'Super Charge', 'Dynamic', '#81d887', '#045d4a'),
  theme('electric-lime', 'Electric Lime', 'Dynamic', '#b4d159', '#455903'),
  theme('lava-glow', 'Lava Glow', 'Dynamic', '#fbb2a9', '#a71811'),
  theme('star-burst', 'Star Burst', 'Dynamic', '#fbadc6', '#a5094f'),
  theme('pixel-pop', 'Pixel Pop', 'Dynamic', '#f7acf4', '#8e1f8e'),
  theme('nebula-drift', 'Nebula Drift', 'Calm', '#ddcffe', '#480b98'),
  theme('nitro-frost', 'Nitro Frost', 'Calm', '#98e3f4', '#043b5d'),
  theme('circuit-rush', 'Circuit Rush', 'Calm', '#ade7b1', '#043e32'),
  theme('kinetic-energy', 'Kinetic Energy', 'Calm', '#cae388', '#2e3c02'),
  theme('inferno-blast', 'Inferno Blast', 'Calm', '#fecec8', '#6b0f0b'),
  theme('hyper-plum', 'Hyper Plum', 'Calm', '#fbc9d8', '#710437'),
  theme('quantum-pulse', 'Quantum Pulse', 'Calm', '#fbc8f8', '#5d0e5d'),
  theme('classic', 'Classic', 'Special', '#e42727', '#e42727'),
]

export function modeOf(req) {
  const mode = cookies(req).ronovi_mode
  return MODES.includes(mode) ? mode : 'light'
}

// What each player picked for themselves on the Browser preferences page.
const ICONS = ['default', 'filled', 'outline', 'thin', 'two-tone']
export const prefsOf = user => ({ icons: 'default', hideMenu: false, christmas: true, snow: true, ...JSON.parse(user?.prefs ?? '{}') })

const ownedUsernames = userId => all('SELECT name FROM ownedUsernames WHERE userId = ? ORDER BY name', userId).map(row => row.name)

function state({ req, user }) {
  return {
    id: user.id, username: user.username, displayName: user.displayName, gender: user.gender, credits: user.credits, acceptsRequests: !!user.acceptsRequests,
    discord: { configured: discord.configured, name: user.discordName, picture: discordPicture(user), shown: !!user.showDiscord, codes: dm.available },
    twoStep: user.twoStep,
    trusted: security.trustedDevices(user.id),
    events: security.recentEvents(user.id),
    sessions: all('SELECT rowid AS id, device, lastSeen FROM sessions WHERE userId = ? AND expiresAt > ? ORDER BY lastSeen DESC', user.id, Date.now())
      .map(session => ({ ...session, current: session.id === user.sessionId })),
    tier: user.tier, tiers: TIERS, badges: badgesOf(user),
    usernames: { owned: ownedUsernames(user.id), slots: usernameSlots(user.tier) },
    fonts: FONTS, font: nameFont(user), canUseFonts: user.tier >= FONT_TIER,
    mode: modeOf(req), theme: user.theme, themes: THEMES, prefs: prefsOf(user), icons: ICONS, background: mediaOf(user.backgroundId), uploadLimit: uploadLimit(user), isStaff: !!user.isStaff, about: user.about, status: user.status,
  }
}

function flag(value) {
  if (typeof value !== 'boolean') throw new ApiError(400, 'Invalid request.')
  return Number(value)
}
function newUsername(user, value) {
  const name = String(value ?? '').trim(), shortest = shortestUsername(user.tier)
  if (!validUsername(name, shortest)) throw new ApiError(400, `Usernames are ${shortest}-20 letters, numbers or one underscore.`)
  if (usernameTaken(name, user.id)) throw new ApiError(400, 'Username already taken.')
  return name
}
function changeTwoStep({ req, user }, method, event, key = null, step = 0) {
  run('UPDATE users SET twoStep = ?, totpKey = ?, totpStep = ? WHERE id = ?', method, key, step, user.id)
  security.forgetTrusted(user.id)
  security.logEvent(req, user.id, event)
}

const setups = temporary('setups', 10 * 60 * 1000)
function takeSetup(user, method) {
  const setup = setups.get(user.id)
  if (setup?.method !== method || setup.expires < Date.now()) throw new ApiError(400, 'This setup expired. Start again.')
  return setup
}

const operations = {
  decorations: ({ user, body }) => saveDecorations(user, body),
  'display-name'({ user, body }) {
    const name = String(body.displayName ?? '').trim()
    if (!validDisplayName(name)) throw new ApiError(400, 'Display name is not valid.')
    run('UPDATE users SET displayName = ? WHERE id = ?', name, user.id)
  },
  async username(context) {
    const { req, user, body } = context
    await confirmPassword(user, body.password)
    transaction(() => {
      const name = newUsername(user, body.username)
      const wait = user.usernameChangedAt + 7 * DAY - Date.now()
      if (wait > 0) throw new ApiError(400, `You can change your username again in ${Math.ceil(wait / DAY)} days.`)
      run('UPDATE users SET username = ?, usernameChangedAt = ? WHERE id = ?', name, Date.now(), user.id)
    })
    security.logEvent(req, user.id, 'Username changed')
  },
  'username/add'({ user, body }) {
    transaction(() => {
      if (ownedUsernames(user.id).length + 1 >= usernameSlots(user.tier)) throw new ApiError(400, "You can't own any more usernames.")
      const name = newUsername(user, body.username)
      if (name.toLowerCase() === user.username.toLowerCase()) throw new ApiError(400, 'You already use that username.')
      run('INSERT INTO ownedUsernames VALUES (?, ?)', name, user.id)
    })
  },
  'username/switch'({ req, user, body }) {
    transaction(() => {
      const next = get('SELECT name FROM ownedUsernames WHERE name = ? AND userId = ?', String(body.username ?? ''), user.id)
      if (!next) throw new ApiError(404, "You don't own that username.")
      run('DELETE FROM ownedUsernames WHERE name = ?', next.name)
      run('INSERT INTO ownedUsernames VALUES (?, ?)', user.username, user.id)
      run('UPDATE users SET username = ? WHERE id = ?', next.name, user.id)
    })
    security.logEvent(req, user.id, 'Username switched')
  },
  async password({ req, user, body }) {
    await confirmPassword(user, body.password)
    validPassword(body.newPassword, user.username)
    run('UPDATE users SET passwordHash = ? WHERE id = ?', await hashPassword(body.newPassword), user.id)
    run('DELETE FROM sessions WHERE userId = ? AND rowid != ?', user.id, user.sessionId)
    security.forgetTrusted(user.id)
    security.logEvent(req, user.id, 'Password changed')
  },
  gender({ user, body }) {
    if (![1, 2, 3].includes(body.gender)) throw new ApiError(400, 'Invalid request.')
    run('UPDATE users SET gender = ? WHERE id = ?', body.gender, user.id)
  },
  'show-discord': ({ user, body }) => void run('UPDATE users SET showDiscord = ? WHERE id = ?', flag(body.on), user.id),
  'friend-requests': ({ user, body }) => void run('UPDATE users SET acceptsRequests = ? WHERE id = ?', flag(body.on), user.id),
  badge({ user, body }) {
    const badges = badgesOf(user), badge = badges.find(b => b.id === body.id)
    if (!badge) throw new ApiError(404, "You don't have that badge.")
    badge.shown = !!flag(body.on)
    run('UPDATE users SET hiddenBadges = ? WHERE id = ?', JSON.stringify(badges.filter(b => !b.shown).map(b => b.id)), user.id)
  },
  font({ user, body }) {
    if (user.tier < FONT_TIER) throw new ApiError(403, `Custom fonts need ${TIERS[FONT_TIER - 1].name}.`)
    if (!FONTS.includes(body.font)) throw new ApiError(400, 'Choose a font.')
    run('UPDATE users SET nameFont = ? WHERE id = ?', body.font, user.id)
  },
  theme({ user, body }) {
    if (!THEMES.some(t => t.key === body.theme)) throw new ApiError(400, 'Choose a theme.')
    run('UPDATE users SET theme = ? WHERE id = ?', body.theme, user.id)
  },
  preference({ user, body }) {
    if (body.name === 'icons' ? !ICONS.includes(body.value) : !['hideMenu', 'christmas', 'snow'].includes(body.name) || typeof body.value !== 'boolean') throw new ApiError(400, 'Invalid request.')
    run('UPDATE users SET prefs = ? WHERE id = ?', JSON.stringify({ ...prefsOf(user), [body.name]: body.value }), user.id)
  },
  about({ user, body }) {
    const about = String(body.about ?? '').trim()
    if (about.length > 1000) throw new ApiError(400, 'Keep your bio to 1,000 characters.')
    run('UPDATE users SET about = ? WHERE id = ?', about, user.id)
  },
  background: ({ user, upload }) => ({ background: setBackground(user, upload) }),
  'background/remove': ({ user }) => void removeBackground(user.id),
  mode({ res, body }) {
    if (!MODES.includes(body.mode)) throw new ApiError(400, 'Choose a mode.')
    setCookie(res, 'ronovi_mode', body.mode, { maxAge: 365 * 24 * 60 * 60 })
  },

  async 'two-step/app'({ user, body }) {
    await confirmPassword(user, body.password)
    const key = security.newKey()
    setups.set(user.id, { method: 'app', key, expires: Date.now() + 10 * 60 * 1000 })
    return { key, link: `otpauth://totp/Rovix:${encodeURIComponent(user.username)}?secret=${key}&issuer=Rovix` }
  },
  'two-step/app/confirm'(context) {
    const { user, body } = context, { key } = takeSetup(user, 'app')
    security.countAttempt(`code:${user.id}`)
    const step = security.matchTotp(key, String(body.code ?? '').replace(/\s/g, ''))
    if (!step) throw new ApiError(400, "That code isn't right. Check that your phone's clock is correct.")
    setups.delete(user.id)
    changeTwoStep(context, 'app', 'Authenticator app turned on', key, step)
  },
  async 'two-step/discord'({ user, body }) {
    if (!user.discordId) throw new ApiError(400, 'Link your Discord account first.')
    if (!dm.available) throw new ApiError(400, "Discord codes aren't available yet.")
    await confirmPassword(user, body.password)
    await security.sendCode(user, 'setup', 'turn on two-step verification')
    setups.set(user.id, { method: 'discord', expires: Date.now() + 10 * 60 * 1000 })
  },
  'two-step/discord/confirm'(context) {
    const { user, body } = context
    takeSetup(user, 'discord')
    if (!security.checkSentCode(user.id, 'setup', String(body.code ?? '').trim())) throw new ApiError(400, "That code isn't right.")
    setups.delete(user.id)
    changeTwoStep(context, 'discord', 'Discord codes turned on')
  },
  async 'two-step/off'(context) {
    await confirmPassword(context.user, context.body.password)
    changeTwoStep(context, 'none', 'Two-step verification turned off')
  },
  'trusted/remove': ({ user, body }) => void run('DELETE FROM trustedDevices WHERE rowid = ? AND userId = ?', Number(body.id) || 0, user.id),
  'sessions/end'({ req, user, body }) {
    const { changes } = run('DELETE FROM sessions WHERE rowid = ? AND userId = ? AND rowid != ?', Number(body.id) || 0, user.id, user.sessionId)
    if (changes) security.logEvent(req, user.id, 'Logged out another device')
  },
  'sessions/end-others'({ req, user }) {
    run('DELETE FROM sessions WHERE userId = ? AND rowid != ?', user.id, user.sessionId)
    security.logEvent(req, user.id, 'Logged out all other devices')
  },
}

export async function handleSettings(context) {
  const { method, pathname, user } = context
  if (!user) throw new ApiError(401, 'Log in first.')
  if (method === 'GET' && pathname === '/api/ronovi/settings') return state(context)
  const name = pathname.slice('/api/ronovi/settings/'.length)
  if (method !== 'POST' || !Object.hasOwn(operations, name)) throw new ApiError(404, 'Not found.')
  return await operations[name](context) ?? {}
}
