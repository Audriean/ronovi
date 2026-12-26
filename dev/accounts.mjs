import { joinDefault } from './communities.mjs'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { get, run, transaction } from './db.mjs'
import { welcome } from './messages.mjs'
import { ApiError, cookies, setCookie } from './http.mjs'
import * as discord from './discord.mjs'
import { clearAttempts, countAttempt, deviceName, finishChallenge, hashToken, logEvent, needsCode, startChallenge } from './security.mjs'

const SESSION_COOKIE = 'ronovi_session'
const SESSION_SECONDS = 30 * 24 * 60 * 60
const scryptAsync = promisify(scrypt)

export async function hashPassword(password) {
  const salt = randomBytes(16)
  const key = await scryptAsync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
  return `${salt.toString('base64')}:${key.toString('base64')}`
}

async function passwordMatches(password, stored) {
  const [salt, expected] = stored.split(':').map(part => Buffer.from(part, 'base64'))
  return timingSafeEqual(await scryptAsync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }), expected)
}
const decoyHash = await hashPassword(randomBytes(16).toString('hex'))

export async function confirmPassword(user, password) {
  countAttempt(`password:${user.id}`)
  if (typeof password !== 'string' || password.length > 200 || !await passwordMatches(password, user.passwordHash)) throw new ApiError(400, "Your current password isn't right.")
  clearAttempts(`password:${user.id}`)
}

export const validUsername = (name, shortest = 3) => typeof name === 'string' && /^[A-Za-z0-9_]{1,20}$/.test(name) && name.length >= shortest && !/^_|_$|_.*_/.test(name)
export const usernameTaken = (name, userId = 0) =>
  !!get('SELECT 1 FROM users WHERE username = ? AND id != ?', name, userId) || !!get('SELECT 1 FROM ownedUsernames WHERE name = ?', name)

export function validPassword(password, username) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new ApiError(400, 'Password must be at least 8 characters.', 7)
  if (password.toLowerCase() === username.toLowerCase()) throw new ApiError(400, 'Password cannot match username.', 8)
}

export const validDisplayName = name => name.length >= 1 && name.length <= 20 && !/[\p{C}<>]|\s{2}/u.test(name)

export function activeBan(userId) {
  return get(`SELECT * FROM moderations WHERE userId = ? AND kind != 'Warning' AND liftedAt IS NULL
    AND (expiresAt IS NULL OR expiresAt > ?) ORDER BY expiresAt IS NULL DESC, expiresAt DESC`, userId, Date.now())
}

function requireNotBanned(userId) {
  const ban = activeBan(userId)
  if (!ban) return
  const until = ban.expiresAt ? `banned until ${new Date(ban.expiresAt).toLocaleString('en')}` : 'closed'
  throw new ApiError(403, `This account is ${until}. Reason: ${ban.reason}`)
}

export const sessionToken = req => cookies(req)[SESSION_COOKIE]

export function currentUser(req) {
  const token = sessionToken(req)
  const user = token && get('SELECT u.*, s.rowid AS sessionId, s.lastSeen FROM sessions s JOIN users u ON u.id = s.userId WHERE s.tokenHash = ? AND s.expiresAt > ?', hashToken(token), Date.now())
  if (user && user.lastSeen < Date.now() - 5 * 60 * 1000) run('UPDATE sessions SET lastSeen = ? WHERE rowid = ?', Date.now(), user.sessionId)
  return user || undefined
}

export function startSession(req, res, userId) {
  requireNotBanned(userId)
  const token = randomBytes(32).toString('base64url')
  run('DELETE FROM sessions WHERE expiresAt < ?', Date.now())
  run('INSERT INTO sessions (tokenHash, userId, expiresAt, device, lastSeen) VALUES (?, ?, ?, ?, ?)', hashToken(token), userId, Date.now() + SESSION_SECONDS * 1000, deviceName(req), Date.now())
  logEvent(req, userId, 'Logged in')
  setCookie(res, SESSION_COOKIE, token, { maxAge: SESSION_SECONDS })
}

export function logout(req, res) {
  const user = currentUser(req)
  if (user) {
    run('DELETE FROM sessions WHERE rowid = ?', user.sessionId)
    logEvent(req, user.id, 'Logged out')
  }
  setCookie(res, SESSION_COOKIE, '', { maxAge: 0 })
  return {}
}

const loggedIn = user => ({ user: { id: user.id, name: user.username, displayName: user.displayName }, isBanned: false })

function challengeAnswer(req) {
  try {
    return JSON.parse(Buffer.from(req.headers['rblx-challenge-metadata'] ?? '', 'base64').toString('utf8')) ?? {}
  } catch {
    return {}
  }
}

export async function login(req, res, body) {
  if (req.headers['rblx-challenge-type'] === 'twostepverification') {
    const user = finishChallenge(req, res, challengeAnswer(req))
    startSession(req, res, user.id)
    return loggedIn(user)
  }
  const name = body.cvalue, password = body.password
  if (typeof name !== 'string' || typeof password !== 'string' || name.length > 50 || password.length > 200) throw new ApiError(400, 'Incorrect username or password.', 1)
  const key = `login:${name.toLowerCase()}`
  // Counted before hashing so parallel guesses can't slip past the limit.
  countAttempt(key)
  const user = get('SELECT * FROM users WHERE username = ?', name)
  if (!await passwordMatches(password, user?.passwordHash ?? decoyHash) || !user) throw new ApiError(403, 'Incorrect username or password.', 1)
  clearAttempts(key)
  requireNotBanned(user.id)
  if (needsCode(req, user)) {
    await startChallenge(res, user)
    throw new ApiError(403, 'Enter your two-step code.', 0, {
      'rblx-challenge-id': 'login', 'rblx-challenge-type': 'twostepverification', 'rblx-challenge-metadata': Buffer.from(JSON.stringify({ method: user.twoStep })).toString('base64'),
    })
  }
  startSession(req, res, user.id)
  return loggedIn(user)
}

export async function createUser({ username, password, birthday, isStaff = false, account = null }) {
  const passwordHash = await hashPassword(password)
  if (usernameTaken(username)) throw new ApiError(400, 'Username already taken.', 6)
  try {
    const id = Number(run(`INSERT INTO users (username, displayName, passwordHash, birthday, isStaff, discordId, discordName, discordAvatar, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, username, username, passwordHash, birthday, Number(isStaff), account?.id ?? null, account?.name ?? null, account?.avatar ?? null, Date.now()).lastInsertRowid)
    welcome(id)
    joinDefault(id)
    return id
  } catch (err) {
    if (/users\.discordId/.test(err.message)) throw new ApiError(400, 'This Discord account is already linked to a Rovix account.', 11)
    if (/users\.username/.test(err.message)) throw new ApiError(400, 'Username already taken.', 6)
    throw err
  }
}

function validBirthday(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = new Date(text + 'T00:00:00Z')
  const years = (Date.now() - date) / (365.25 * 24 * 60 * 60 * 1000)
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(text) && years >= 0 && years <= 120
}

export async function signup(req, res, body) {
  const account = discord.pending(req)
  if (!discord.configured) throw new ApiError(400, 'Sign-ups are closed until Discord sign-in is set up on this server.', 10)
  if (!account) throw new ApiError(400, 'Verify with Discord before signing up.', 10)
  if (!validUsername(body.username)) throw new ApiError(400, 'Username is not valid.', 5)
  validPassword(body.password, body.username)
  if (!validBirthday(body.birthday)) throw new ApiError(400, 'Birthday is not valid.', 4)
  const userId = await createUser({ ...body, isStaff: false, account })
  discord.clearPending(res)
  startSession(req, res, userId)
  return { userId, returnUrl: '/home?nu=true' }
}

export function linkDiscord(userId, account) {
  return transaction(() => {
    const owner = get('SELECT id FROM users WHERE discordId = ?', account.id)
    if (owner && owner.id !== userId) return false
    run('UPDATE users SET discordId = ?, discordName = ?, discordAvatar = ? WHERE id = ?', account.id, account.name, account.avatar ?? null, userId)
    return true
  })
}
