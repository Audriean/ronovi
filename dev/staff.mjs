import { all, get, getMeta, run, setMeta, transaction } from './db.mjs'
import { pictureUrl } from './avatar.mjs'
import { findItem, grant } from './catalog.mjs'
import { communitiesOf, deleteCommunity, searchCommunities } from './communities.mjs'
import { mediaOf, removeBackground } from './media.mjs'
import { isOnline } from './profile.mjs'
import { redraw, renderStatus, retryAll } from './render.mjs'
import { ApiError } from './http.mjs'
import { activeBan, usernameTaken, validDisplayName, validUsername } from './accounts.mjs'
import { shortestUsername, TIERS, VERIFIED_TIER } from './donators.mjs'
import { messageText, sendFromSite } from './messages.mjs'
import { forgetTrusted } from './security.mjs'

const DAY = 24 * 60 * 60 * 1000
const audit = (staff, action, targetId, details) =>
  run('INSERT INTO audit (staffId, action, targetId, details, createdAt) VALUES (?, ?, ?, ?, ?)', staff.id, action, targetId, details, Date.now())

const count = (sql, ...args) => get(`SELECT COUNT(*) AS n FROM ${sql}`, ...args).n
function activity(limit, { action = '', q = '' } = {}) {
  return all(`SELECT a.createdAt, s.username AS staff, a.action, t.username AS target, a.targetId, a.details
    FROM audit a JOIN users s ON s.id = a.staffId JOIN users t ON t.id = a.targetId
    WHERE (? = '' OR a.action = ?) AND (? = '' OR instr(lower(s.username || ' ' || t.username || ' ' || a.details), lower(?))) ORDER BY a.id DESC LIMIT ?`, action, action, q, q, limit)
}
const BANNED = "SELECT userId FROM moderations WHERE kind != 'Warning' AND liftedAt IS NULL AND (expiresAt IS NULL OR expiresAt > ?)"

function overview() {
  const now = Date.now(), today = Math.floor(now / DAY), first = today - 13
  const joined = new Map(all('SELECT CAST(createdAt / ? AS INTEGER) AS day, COUNT(*) AS n FROM users WHERE createdAt >= ? GROUP BY day', DAY, first * DAY).map(row => [row.day, row.n]))
  return {
    players: count('users'), newToday: count('users WHERE createdAt > ?', now - DAY),
    online: get('SELECT COUNT(DISTINCT userId) AS n FROM sessions WHERE lastSeen > ?', now - 7 * 60 * 1000).n,
    discordLinked: count('users WHERE discordId IS NOT NULL'), staff: count('users WHERE isStaff = 1'),
    activeBans: get(`SELECT COUNT(DISTINCT userId) AS n FROM (${BANNED})`, now).n,
    credits: get('SELECT SUM(credits) AS n FROM users').n, items: count('inventory'), communities: count('communities'),
    signups: Array.from({ length: 14 }, (_, i) => ({ day: new Date((first + i) * DAY).toISOString().slice(0, 10), count: joined.get(first + i) ?? 0 })),
    newest: all('SELECT * FROM users ORDER BY id DESC LIMIT 6').map(summary), renderer: renderStatus(), notice: getMeta('notice') ?? '', recent: activity(8),
  }
}

const banOf = id => { const ban = activeBan(id); return ban && { kind: ban.kind, reason: ban.reason, expiresAt: ban.expiresAt } }
const summary = user => ({
  id: user.id, username: user.username, displayName: user.displayName, credits: user.credits, verified: !!user.verified, isStaff: !!user.isStaff, tier: user.tier, twoStep: user.twoStep,
  discordName: user.discordName, createdAt: user.createdAt, head: pictureUrl(user.id, 'Headshot'), online: isOnline(user.id), ban: banOf(user.id) ?? null,
})

const FILTERS = { all: '1', staff: 'isStaff = 1', verified: 'verified = 1', donators: 'tier > 0', banned: `id IN (${BANNED})`, discord: 'discordId IS NOT NULL' }
const ORDERS = { newest: 'id DESC', oldest: 'id', credits: 'credits DESC, id', name: 'username' }
const PAGE = 25
function players(query) {
  const q = (query.get('q') ?? '').trim().slice(0, 50), filter = Object.hasOwn(FILTERS, query.get('filter') ?? '') ? query.get('filter') : 'all', order = Object.hasOwn(ORDERS, query.get('order') ?? '') ? query.get('order') : 'newest'
  const where = `(instr(lower(username), lower(?)) OR instr(lower(displayName), lower(?)) OR instr(lower(discordName), lower(?)) OR CAST(id AS TEXT) = ?) AND ${FILTERS[filter]}`
  const args = [q, q, q, q, ...filter === 'banned' ? [Date.now()] : []], skip = Math.max(0, Math.trunc(Number(query.get('skip'))) || 0)
  return { total: count(`users WHERE ${where}`, ...args), players: all(`SELECT * FROM users WHERE ${where} ORDER BY ${ORDERS[order]} LIMIT ? OFFSET ?`, ...args, PAGE, skip).map(summary), page: PAGE }
}

function player(id) {
  const user = get('SELECT * FROM users WHERE id = ?', Number(id))
  if (!user) throw new ApiError(404, 'Player not found.')
  return {
    ...summary(user), about: user.about, status: user.status, background: mediaOf(user.backgroundId), body: pictureUrl(user.id, 'Avatar'),
    lastSeen: get('SELECT MAX(lastSeen) AS at FROM sessions WHERE userId = ?', user.id).at, sessions: count('sessions WHERE userId = ? AND expiresAt > ?', user.id, Date.now()),
    friends: count('friends WHERE userId = ?', user.id), items: count('inventory WHERE userId = ?', user.id),
    inventory: all('SELECT itemType AS type, itemId AS id, name, createdAt FROM inventory WHERE userId = ? ORDER BY createdAt DESC, itemId LIMIT 60', user.id),
    transactions: all('SELECT amount, description, kind, createdAt FROM transactions WHERE userId = ? ORDER BY id DESC LIMIT 30', user.id),
    moderations: all('SELECT kind, reason, createdAt, expiresAt, liftedAt FROM moderations WHERE userId = ? ORDER BY id DESC LIMIT 50', user.id),
    communities: communitiesOf(user.id), history: all('SELECT a.createdAt, s.username AS staff, a.action, a.details FROM audit a JOIN users s ON s.id = a.staffId WHERE a.targetId = ? ORDER BY a.id DESC LIMIT 50', user.id),
  }
}

const moderation = () => ({
  records: all('SELECT m.id, m.userId, u.username, m.kind, m.reason, m.createdAt, m.expiresAt, m.liftedAt FROM moderations m JOIN users u ON u.id = m.userId ORDER BY m.id DESC LIMIT 200')
    .map(row => ({ ...row, active: row.kind !== 'Warning' && !row.liftedAt && (!row.expiresAt || row.expiresAt > Date.now()) })),
})
const backgrounds = () => ({
  backgrounds: all("SELECT m.id, m.type, m.size, m.createdAt, u.id AS userId, u.username FROM media m JOIN users u ON u.backgroundId = m.id ORDER BY m.createdAt DESC LIMIT 100")
    .map(row => ({ ...row, ...mediaOf(row.id), id: row.id })),
})
const recentPosts = query => ({
  posts: all(`SELECT p.id, p.text, p.createdAt, p.communityId, c.name AS community, u.id AS userId, u.username FROM communityPosts p JOIN communities c ON c.id = p.communityId JOIN users u ON u.id = p.userId
    WHERE instr(lower(p.text || ' ' || u.username || ' ' || c.name), lower(?)) ORDER BY p.id DESC LIMIT 100`, (query.get('q') ?? '').trim().slice(0, 50)),
})

export const PLATFORMS = ['windows', 'android', 'ios', 'studio']
export const downloadLinks = () => ({ ...Object.fromEntries(PLATFORMS.map(name => [name, ''])), ...JSON.parse(getMeta('downloads') ?? '{}') })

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
  'end-sessions'(staff, user) {
    if (user.id === staff.id) throw new ApiError(400, 'Use Settings to log out your own devices.')
    const { changes } = run('DELETE FROM sessions WHERE userId = ?', user.id)
    audit(staff, 'logged out', user.id, `${changes} device${changes === 1 ? '' : 's'}`)
  },
  'clear-profile'(staff, user, body) {
    const reason = reasonOf(body)
    run("UPDATE users SET about = '', status = '' WHERE id = ?", user.id)
    removeBackground(user.id)
    audit(staff, 'profile cleared', user.id, reason)
  },
  'remove-background'(staff, user) {
    if (!user.backgroundId) throw new ApiError(400, 'They have no background.')
    removeBackground(user.id)
    audit(staff, 'background removed', user.id, '')
  },
  'give-item'(staff, user, body, item) {
    if (get('SELECT 1 FROM inventory WHERE userId = ? AND itemType = ? AND itemId = ?', user.id, item.itemType, item.id)) throw new ApiError(400, `${user.username} already owns ${item.name}.`)
    grant(user.id, item)
    audit(staff, 'item given', user.id, `${item.name} (${item.id})`)
  },
  'take-item'(staff, user, body) {
    const type = body.type === 'Bundle' ? 'Bundle' : 'Asset', row = get('SELECT name FROM inventory WHERE userId = ? AND itemType = ? AND itemId = ?', user.id, type, Number(body.id) || 0)
    if (!row) throw new ApiError(404, "They don't own that item.")
    run('DELETE FROM inventory WHERE userId = ? AND itemType = ? AND itemId = ?', user.id, type, Number(body.id))
    audit(staff, 'item taken', user.id, `${row.name} (${Number(body.id)})`)
  },
  redraw(staff, user) {
    pictureUrl(user.id, 'Avatar')
    redraw(user.id)
    audit(staff, 'avatar redrawn', user.id, '')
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

const siteOperations = {
  announcement(staff, body) {
    const { subject, text } = messageText(body)
    const players = all('SELECT id FROM users')
    for (const { id } of players) sendFromSite(id, subject, text)
    audit(staff, 'message to everyone', staff.id, subject)
    return { sent: players.length }
  },
  notice(staff, body) {
    const text = String(body.text ?? '').trim()
    if (text.length > 200) throw new ApiError(400, 'Keep the notice to 200 characters.')
    setMeta('notice', text)
    audit(staff, 'site notice', staff.id, text || 'Removed')
    return {}
  },
  downloads(staff, body) {
    const links = {}
    for (const name of PLATFORMS) {
      const link = String(body[name] ?? '').trim()
      if (link && !(URL.canParse(link) && new URL(link).protocol === 'https:' && link.length <= 500)) throw new ApiError(400, 'Links have to start with https://')
      links[name] = link
    }
    setMeta('downloads', JSON.stringify(links))
    audit(staff, 'download links', staff.id, PLATFORMS.filter(name => links[name]).join(', ') || 'All removed')
    return {}
  },
  'avatars/retry'(staff) {
    const changed = retryAll()
    audit(staff, 'avatars retried', staff.id, String(changed))
    return { changed }
  },
  'communities/verify'(staff, body) {
    const { changes } = run('UPDATE communities SET verified = ? WHERE id = ?', Number(body.on === true), Number(body.id) || 0)
    if (!changes) throw new ApiError(404, 'Community not found.')
    audit(staff, 'community badge', staff.id, `${get('SELECT name FROM communities WHERE id = ?', Number(body.id)).name}: ${body.on === true ? 'given' : 'removed'}`)
    return {}
  },
  'communities/delete'(staff, body) {
    const reason = reasonOf(body), row = deleteCommunity(body.id)
    audit(staff, 'community deleted', row.ownerId ?? staff.id, `${row.name}: ${reason}`)
    return {}
  },
  'posts/delete'(staff, body) {
    const post = get('SELECT * FROM communityPosts WHERE id = ?', Number(body.id) || 0)
    if (!post) throw new ApiError(404, 'That post is already gone.')
    run('DELETE FROM communityPosts WHERE id = ?', post.id)
    audit(staff, 'post deleted', post.userId, post.text.slice(0, 100))
    return {}
  },
}

const lists = {
  overview, players, moderation, backgrounds, posts: recentPosts, avatars: () => ({ ...renderStatus(), stuck: all('SELECT u.id, u.username, r.tries, r.createdAt FROM users u JOIN renders r ON r.id = u.renderId WHERE r.head IS NULL OR r.redo = 1 LIMIT 50') }),
  communities: query => ({ communities: searchCommunities((query.get('q') ?? '').trim().slice(0, 50), 100) }),
  downloads: () => ({ links: downloadLinks() }),
  activity: query => ({ activity: activity(200, { action: query.get('action') ?? '', q: (query.get('q') ?? '').trim().slice(0, 50) }), actions: all('SELECT DISTINCT action FROM audit ORDER BY action').map(row => row.action) }),
}

export async function handleStaff(staff, method, pathname, query, body) {
  if (!staff?.isStaff) throw new ApiError(403, 'Staff access is required.')
  const path = pathname.slice('/api/staff/'.length), [, id, name] = path.match(/^players\/(\d{1,15})(?:\/([a-z-]+))?$/) ?? []
  if (method === 'GET') {
    if (id && !name) return player(id)
    if (Object.hasOwn(lists, path)) return lists[path](query)
  }
  if (method === 'POST' && Object.hasOwn(siteOperations, path)) return transaction(() => siteOperations[path](staff, body))
  if (method === 'POST' && Object.hasOwn(operations, name ?? '')) {
    // Looked up first, because a database transaction can't wait for Roblox.
    const item = name === 'give-item' ? await findItem(body.type === 'Bundle' ? 'Bundle' : 'Asset', wholeNumber(body.id, 1, Number.MAX_SAFE_INTEGER, 'Enter the item number from its marketplace address.')) : null
    if (name === 'give-item' && !item) throw new ApiError(404, 'There is no item with that number.')
    return transaction(() => {
      const user = get('SELECT * FROM users WHERE id = ?', Number(id))
      if (!user) throw new ApiError(404, 'Player not found.')
      operations[name](staff, user, body, item)
      return {}
    })
  }
  throw new ApiError(404, 'Not found.')
}
