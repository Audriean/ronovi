import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto'
import { all, get, run, temporary } from './db.mjs'
import { ApiError, cookies, mac, sameText, setCookie } from './http.mjs'
import { sendDm } from './dm.mjs'

const MINUTE = 60 * 1000
const TRUSTED_COOKIE = 'ronovi_trusted', TRUSTED_SECONDS = 14 * 24 * 60 * 60
const CHALLENGE_COOKIE = 'ronovi_challenge', CHALLENGE_SECONDS = 10 * 60

export const hashToken = token => createHash('sha256').update(token).digest('hex')

export function deviceName(req) {
  const agent = req.headers['user-agent'] ?? ''
  const browser = [[/Edg\//, 'Edge'], [/OPR\//, 'Opera'], [/Firefox\//, 'Firefox'], [/Chrome\//, 'Chrome'], [/Safari\//, 'Safari']].find(([pattern]) => pattern.test(agent))?.[1]
  const system = [[/Windows/, 'Windows'], [/Android/, 'Android'], [/iPhone|iPad/, 'iOS'], [/Mac OS X/, 'macOS'], [/Linux/, 'Linux']].find(([pattern]) => pattern.test(agent))?.[1]
  return browser ? `${browser} on ${system ?? 'an unknown system'}` : 'Unknown device'
}
const addressTag = req => mac('address', req.socket.remoteAddress ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 10).toLowerCase()

export function logEvent(req, userId, event) {
  run('INSERT INTO securityEvents (userId, event, device, address, createdAt) VALUES (?, ?, ?, ?, ?)', userId, event, deviceName(req), addressTag(req), Date.now())
  run('DELETE FROM securityEvents WHERE userId = ? AND id NOT IN (SELECT id FROM securityEvents WHERE userId = ? ORDER BY id DESC LIMIT 50)', userId, userId)
}
export const recentEvents = userId => all('SELECT event, device, address, createdAt FROM securityEvents WHERE userId = ? ORDER BY id DESC LIMIT 10', userId)

const failures = temporary('failures', 10 * MINUTE)
export function countAttempt(key, message = 'Too many attempts. Try again in a few minutes.') {
  const recent = (failures.get(key) ?? []).filter(at => at > Date.now() - 10 * MINUTE)
  if (recent.length >= 10) throw new ApiError(429, message, 7)
  failures.set(key, [...recent, Date.now()])
}
export const clearAttempts = key => failures.delete(key)

export function trustDevice(req, res, userId) {
  const token = randomBytes(32).toString('base64url')
  run('INSERT INTO trustedDevices (tokenHash, userId, device, createdAt, expiresAt) VALUES (?, ?, ?, ?, ?)', hashToken(token), userId, deviceName(req), Date.now(), Date.now() + TRUSTED_SECONDS * 1000)
  setCookie(res, TRUSTED_COOKIE, token, { maxAge: TRUSTED_SECONDS })
}
function isTrusted(req, userId) {
  const token = cookies(req)[TRUSTED_COOKIE]
  return !!token && !!get('SELECT 1 FROM trustedDevices WHERE tokenHash = ? AND userId = ? AND expiresAt > ?', hashToken(token), userId, Date.now())
}
export const trustedDevices = userId => all('SELECT rowid AS id, device, createdAt, expiresAt FROM trustedDevices WHERE userId = ? AND expiresAt > ? ORDER BY createdAt DESC', userId, Date.now())
export const forgetTrusted = userId => run('DELETE FROM trustedDevices WHERE userId = ?', userId)

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function newKey() {
  return Array.from(randomBytes(32), byte => ALPHABET[byte % 32]).join('')
}
function keyBytes(key) {
  const bits = Array.from(key, letter => ALPHABET.indexOf(letter).toString(2).padStart(5, '0')).join('')
  return Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2)))
}
export function totp(key, step) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', keyBytes(key)).update(counter).digest()
  const number = digest.readUInt32BE(digest[19] & 15) & 0x7fffffff
  return String(number % 1e6).padStart(6, '0')
}
// Returns the matching time step so the caller can refuse the same code twice.
export function matchTotp(key, code, after = 0) {
  const now = Math.floor(Date.now() / 30000)
  return [now - 1, now, now + 1].find(step => step > after && sameText(totp(key, step), code)) ?? null
}

const sentCodes = temporary('sentCodes', 10 * MINUTE), sends = temporary('sends', 60 * MINUTE)
export async function sendCode(user, purpose, use) {
  const key = `${user.id}|${purpose}`, now = Date.now()
  if (sentCodes.get(key)?.sentAt > now - 30000) throw new ApiError(429, 'Wait 30 seconds before asking for another code.')
  const recent = (sends.get(user.id) ?? []).filter(at => at > now - 60 * MINUTE)
  if (recent.length >= 5) throw new ApiError(429, 'Too many codes requested. Try again later.')
  sends.set(user.id, [...recent, now])
  const code = String(randomInt(1e6)).padStart(6, '0')
  sentCodes.set(key, { hash: hashToken(code), sentAt: now, expires: now + 10 * MINUTE, tries: 0 })
  if (await sendDm(user.discordId, `Your Ronovi code is **${code}**. Use it to ${use}. It expires in 10 minutes. If you didn't ask for this, change your password.`)) return
  sentCodes.delete(key)
  throw new ApiError(502, "Couldn't message you on Discord. Allow direct messages from server members, or log in with Discord instead.")
}
export function checkSentCode(userId, purpose, code) {
  const key = `${userId}|${purpose}`, entry = sentCodes.get(key)
  if (!entry || entry.expires < Date.now() || ++entry.tries > 5) {
    sentCodes.delete(key)
    return false
  }
  sentCodes.set(key, entry)
  if (!sameText(entry.hash, hashToken(code))) return false
  sentCodes.delete(key)
  return true
}

const challenges = temporary('challenges', CHALLENGE_SECONDS * 1000)
export const needsCode = (req, user) => user.twoStep !== 'none' && !isTrusted(req, user.id)

export async function startChallenge(res, user) {
  if (user.twoStep === 'discord') await sendCode(user, 'login', 'finish logging in')
  const id = randomBytes(32).toString('base64url')
  challenges.set(id, { userId: user.id, expires: Date.now() + CHALLENGE_SECONDS * 1000 })
  setCookie(res, CHALLENGE_COOKIE, id, { maxAge: CHALLENGE_SECONDS })
}

export function finishChallenge(req, res, { code, trust }) {
  const id = cookies(req)[CHALLENGE_COOKIE], challenge = challenges.get(id)
  if (!challenge || challenge.expires < Date.now()) throw new ApiError(400, 'This login expired. Start again.')
  const user = get('SELECT * FROM users WHERE id = ?', challenge.userId)
  countAttempt(`code:${user.id}`)
  if (!checkCode(user, code)) throw new ApiError(400, "That code isn't right.")
  clearAttempts(`code:${user.id}`)
  challenges.delete(id)
  setCookie(res, CHALLENGE_COOKIE, '', { maxAge: 0 })
  if (trust === true) trustDevice(req, res, user.id)
  return user
}

function checkCode(user, code) {
  const text = String(code ?? '').replace(/\s/g, '')
  if (!/^\d{6}$/.test(text)) return false
  if (user.twoStep === 'discord') return checkSentCode(user.id, 'login', text)
  if (user.twoStep !== 'app') return true
  const step = matchTotp(user.totpKey, text, user.totpStep)
  if (step) run('UPDATE users SET totpStep = ? WHERE id = ?', step, user.id)
  return !!step
}
