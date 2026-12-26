import { all, get, run, transaction } from './db.mjs'
import { ApiError } from './http.mjs'
import { activeBan, usernameTaken, validDisplayName, validUsername } from './accounts.mjs'
import { shortestUsername, TIERS, VERIFIED_TIER } from './donators.mjs'
import { messageText, sendFromSite } from './messages.mjs'
import { forgetTrusted } from './security.mjs'

const DAY = 24 * 60 * 60 * 1000
const audit = (staff, action, targetId, details) =>
  run('INSERT INTO audit (staffId, action, targetId, details, createdAt) VALUES (?, ?, ?, ?, ?)', staff.id, action, targetId, details, Date.now())

const activity = limit => all(`SELECT a.createdAt, s.username AS staff, a.action, t.username AS target, a.details
  FROM audit a JOIN users s ON s.id = a.staffId JOIN users t ON t.id = a.targetId ORDER BY a.id DESC LIMIT ?`, limit)

function overview() {
  const now = Date.now()
  const count = (sql, ...args) => get(`SELECT COUNT(*) AS n FROM ${sql}`, ...args).n
  return {
    players: count('users'),
    newToday: count('users WHERE createdAt > ?', now - DAY),
    discordLinked: count('users WHERE discordId IS NOT NULL'),
    staff: count('users WHERE isStaff = 1'),
    activeBans: get(`SELECT COUNT(DISTINCT userId) AS n FROM moderations WHERE kind != 'Warning' AND liftedAt IS NULL AND (expiresAt IS NULL OR expiresAt > ?)`, now).n,
    recent: activity(8),
  }
}

function players(query) {
  return all(`SELECT id, username, displayName, credits, verified, isStaff, tier, twoStep, discordName, createdAt FROM users
    WHERE instr(lower(username), lower(?)) OR instr(lower(displayName), lower(?)) OR instr(lower(discordName), lower(?)) OR CAST(id AS TEXT) = ?
    ORDER BY id DESC LIMIT 100`, query, query, query, query)
    .map(user => {
      const ban = activeBan(user.id)
      return { ...user, verified: !!user.verified, isStaff: !!user.isStaff, ban: ban && { kind: ban.kind, reason: ban.reason, expiresAt: ban.expiresAt } }
    })
}

function reasonOf(body) {
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (!reason || reason.length > 200) throw new ApiError(400, 'Give a reason of up to 200 characters.')
  return reason
}
function wholeNumber(value, min, max, message) {
  const number = value === '' || value == null ? NaN : Number(value)
  if (!Number.isInteger(number) || number < min || number > max) throw new ApiError(400, message)
  return number
}

const operations = {
  credits(staff, user, body) {
    const amount = wholeNumber(body.amount, -1e9, 1e9, 'Enter a whole number of credits.')
    if (!amount) throw new ApiError(400, 'Enter an amount other than zero.')
    const reason = reasonOf(body)
    const balance = user.credits + amount
    if (balance < 0) throw new ApiError(400, `${user.username} only has ${user.credits.toLocaleString('en')} credits.`)
    if (balance > 1e12) throw new ApiError(400, 'That balance is too large.')
    run('UPDATE users SET credits = ? WHERE id = ?', balance, user.id)
    run('INSERT INTO transactions (userId, amount, description, createdAt) VALUES (?, ?, ?, ?)', user.id, amount, reason, Date.now())
    audit(staff, 'credits', user.id, `${amount > 0 ? '+' : ''}${amount.toLocaleString('en')} credits: ${reason}`)
  },
  rename(staff, user, body) {
    const username = String(body.username ?? '').trim() || user.username
    const displayName = String(body.displayName ?? '').trim() || user.displayName
    if (!validUsername(username, shortestUsername(user.tier))) throw new ApiError(400, 'Usernames are 3-20 letters, numbers or one underscore.')
    if (!validDisplayName(displayName)) throw new ApiError(400, 'That display name is not valid.')
    if (usernameTaken(username, user.id)) throw new ApiError(400, 'Username already taken.')
    run('UPDATE users SET username = ?, displayName = ? WHERE id = ?', username, displayName, user.id)
    audit(staff, 'rename', user.id, `${user.username} (${user.displayName}) to ${username} (${displayName})`)
  },
  verified(staff, user, body) {
    run('UPDATE users SET verified = ? WHERE id = ?', Number(body.on === true), user.id)
    audit(staff, 'verified badge', user.id, body.on === true ? 'Given' : 'Removed')
  },
  tier(staff, user, body) {
    const tier = wholeNumber(body.tier, 0, TIERS.length, 'Choose a tier.')
    // tierPaid stops a tier being taken away and given back for its credits.
    const owed = TIERS.slice(user.tierPaid, tier).reduce((sum, t) => sum + t.credits, 0)
    run('UPDATE users SET tier = ?, tierPaid = MAX(tierPaid, ?), credits = credits + ?, verified = MAX(verified, ?) WHERE id = ?', tier, tier, owed, Number(tier >= VERIFIED_TIER), user.id)
    if (owed) run('INSERT INTO transactions (userId, amount, description, createdAt) VALUES (?, ?, ?, ?)', user.id, owed, `${TIERS[tier - 1].name} reward`, Date.now())
    audit(staff, 'donator tier', user.id, tier ? TIERS[tier - 1].name : 'Removed')
  },
  'reset-two-step'(staff, user, body) {
    if (user.isStaff && user.id !== staff.id) throw new ApiError(400, 'Remove their staff access first.')
    const reason = reasonOf(body)
    run("UPDATE users SET twoStep = 'none', totpKey = NULL WHERE id = ?", user.id)
    forgetTrusted(user.id)
    audit(staff, 'two-step reset', user.id, reason)
  },
  moderate(staff, user, body) {
    if (user.id === staff.id) throw new ApiError(400, "You can't warn or ban yourself.")
    if (!['Warning', 'Ban', 'Terminate'].includes(body.kind)) throw new ApiError(400, 'Choose an action.')
    if (user.isStaff && body.kind !== 'Warning') throw new ApiError(400, 'Remove their staff access first.')
    const days = body.kind === 'Ban' ? wholeNumber(body.days, 1, 3650, 'Ban length must be 1 to 3650 days.') : null
    const reason = reasonOf(body)
    run('INSERT INTO moderations (userId, kind, reason, createdAt, expiresAt) VALUES (?, ?, ?, ?, ?)', user.id, body.kind, reason, Date.now(), days && Date.now() + days * DAY)
    if (body.kind !== 'Warning') run('DELETE FROM sessions WHERE userId = ?', user.id)
    audit(staff, body.kind.toLowerCase(), user.id, (days ? `${days} day${days === 1 ? '' : 's'}: ` : '') + reason)
  },
  message(staff, user, body) {
    const { subject, text } = messageText(body)
    sendFromSite(user.id, subject, text)
    audit(staff, 'message', user.id, subject)
  },
  'lift-ban'(staff, user) {
    run(`UPDATE moderations SET liftedAt = ? WHERE userId = ? AND kind != 'Warning' AND liftedAt IS NULL`, Date.now(), user.id)
    audit(staff, 'lift ban', user.id, '')
  },
  staff(staff, user, body) {
    if (user.id === staff.id) throw new ApiError(400, "You can't change your own staff access.")
    if (body.on === true && activeBan(user.id)) throw new ApiError(400, 'Lift their ban first.')
    run('UPDATE users SET isStaff = ? WHERE id = ?', Number(body.on === true), user.id)
    audit(staff, 'staff access', user.id, body.on === true ? 'Given' : 'Removed')
  },
}

export function handleStaff(staff, method, pathname, query, body) {
  if (!staff?.isStaff) throw new ApiError(403, 'Staff access is required.')
  if (method === 'GET') {
    if (pathname === '/api/staff/overview') return overview()
    if (pathname === '/api/staff/players') return { players: players((query.get('q') ?? '').trim().slice(0, 50)) }
    if (pathname === '/api/staff/activity') return { activity: activity(200) }
  }
  if (method === 'POST' && pathname === '/api/staff/announcement') {
    const { subject, text } = messageText(body)
    return transaction(() => {
      const players = all('SELECT id FROM users')
      for (const { id } of players) sendFromSite(id, subject, text)
      audit(staff, 'message to everyone', staff.id, subject)
      return { sent: players.length }
    })
  }
  const [, id, name] = pathname.match(/^\/api\/staff\/players\/(\d{1,15})\/([a-z-]+)$/) ?? []
  if (method === 'POST' && Object.hasOwn(operations, name ?? '')) {
    return transaction(() => {
      const user = get('SELECT * FROM users WHERE id = ?', Number(id))
      if (!user) throw new ApiError(404, 'Player not found.')
      operations[name](staff, user, body)
      return {}
    })
  }
  throw new ApiError(404, 'Not found.')
}
