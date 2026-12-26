import { all, get, getMeta, run, setMeta, transaction } from './db.mjs'
import { ApiError } from './http.mjs'
import { frameOf } from './decorations.mjs'
import { pictureUrl } from './avatar.mjs'
import { deleteMedia, mediaOf, storeUpload } from './media.mjs'

const MAX_OWNED = 5, MAX_JOINED = 100, PAGE = 20

// Everyone starts out in the site's own community. It has no owner, so staff look after it.
if (!getMeta('community')) transaction(() => {
  const now = Date.now()
  run('INSERT OR IGNORE INTO communities (name, description, verified, createdAt) VALUES (?, ?, 1, ?)', 'Rovix Community', 'The official Rovix community. Everyone who joins Rovix is a member.\n\nNews and updates are posted here.', now)
  const { id } = get('SELECT id FROM communities WHERE name = ?', 'Rovix Community')
  run('INSERT OR IGNORE INTO communityMembers (communityId, userId, joinedAt) SELECT ?, id, ? FROM users', id, now)
  setMeta('community', String(id))
})
const siteCommunity = () => Number(getMeta('community'))
export const joinDefault = userId => void run('INSERT OR IGNORE INTO communityMembers (communityId, userId, joinedAt) SELECT id, ?, ? FROM communities WHERE id = ?', userId, Date.now(), siteCommunity())

const person = user => ({ id: user.id, username: user.username, displayName: user.displayName, verified: !!user.verified, head: pictureUrl(user.id, 'Headshot'), frame: frameOf(user) })
const shape = row => ({ id: row.id, name: row.name, description: row.description, verified: !!row.verified, icon: mediaOf(row.iconId)?.url ?? null, members: row.members ?? get('SELECT COUNT(*) AS n FROM communityMembers WHERE communityId = ?', row.id).n, official: row.id === siteCommunity() })
const WITH_COUNT = 'SELECT c.*, (SELECT COUNT(*) FROM communityMembers m WHERE m.communityId = c.id) AS members FROM communities c'
const isMember = (id, userId) => !!get('SELECT 1 FROM communityMembers WHERE communityId = ? AND userId = ?', id, userId)
const canManage = (row, user) => row.ownerId === user.id || !!user.isStaff

export const communitiesOf = userId => all(`${WITH_COUNT} JOIN communityMembers j ON j.communityId = c.id WHERE j.userId = ? ORDER BY j.joinedAt, c.id`, userId)
  .map(row => ({ ...shape(row), role: row.ownerId === userId ? 'Owner' : 'Member' }))
export const searchCommunities = (query = '', limit = 60) => all(`${WITH_COUNT} WHERE instr(lower(c.name), lower(?)) ORDER BY members DESC, c.id LIMIT ?`, query, limit)
  .map(row => ({ ...shape(row), owner: get('SELECT username FROM users WHERE id = ?', row.ownerId ?? 0)?.username ?? null, createdAt: row.createdAt }))

function find(id) {
  const row = get('SELECT * FROM communities WHERE id = ?', Number(id))
  if (!row) throw new ApiError(404, 'Community not found.')
  return row
}
function words(value, max, message, min = 1) {
  const text = String(value ?? '').trim()
  if (text.length < min || text.length > max) throw new ApiError(400, message)
  return text
}
function nameOf(value, id = 0) {
  const name = words(value, 50, 'Names are 3 to 50 characters.', 3).replace(/\s+/g, ' ')
  if (get('SELECT 1 FROM communities WHERE name = ? AND id != ?', name, id)) throw new ApiError(400, 'That name is already taken.')
  return name
}
const aboutOf = value => words(value, 1000, 'Keep the description to 1,000 characters.', 0)

const posts = (id, before) => {
  const rows = all('SELECT p.id AS postId, p.text, p.createdAt AS postedAt, u.* FROM communityPosts p JOIN users u ON u.id = p.userId WHERE p.communityId = ? AND p.id < ? ORDER BY p.id DESC LIMIT ?', id, before || Number.MAX_SAFE_INTEGER, PAGE + 1)
  return { posts: rows.slice(0, PAGE).map(row => ({ id: row.postId, text: row.text, createdAt: row.postedAt, author: person(row) })), more: rows.length > PAGE }
}
const members = (id, skip) => {
  const owner = get('SELECT ownerId FROM communities WHERE id = ?', id).ownerId
  const rows = all('SELECT u.* FROM communityMembers m JOIN users u ON u.id = m.userId WHERE m.communityId = ? ORDER BY u.id = ? DESC, m.joinedAt, u.id LIMIT ? OFFSET ?', id, owner ?? 0, PAGE + 1, skip)
  return { members: rows.slice(0, PAGE).map(row => ({ ...person(row), role: row.id === owner ? 'Owner' : 'Member' })), more: rows.length > PAGE }
}

const operations = {
  join(row, user) {
    if (get('SELECT COUNT(*) AS n FROM communityMembers WHERE userId = ?', user.id).n >= MAX_JOINED) throw new ApiError(400, `You can join up to ${MAX_JOINED} communities.`)
    run('INSERT OR IGNORE INTO communityMembers (communityId, userId, joinedAt) VALUES (?, ?, ?)', row.id, user.id, Date.now())
  },
  leave(row, user) {
    if (row.ownerId === user.id) throw new ApiError(400, "You own this community, so you can't leave it.")
    run('DELETE FROM communityMembers WHERE communityId = ? AND userId = ?', row.id, user.id)
  },
  post(row, user, body) {
    if (!isMember(row.id, user.id)) throw new ApiError(403, 'Join this community to post.')
    const text = words(body.text, 500, 'Posts are 1 to 500 characters.')
    if (get('SELECT 1 FROM communityPosts WHERE userId = ? AND createdAt > ?', user.id, Date.now() - 5000)) throw new ApiError(429, 'Wait a few seconds before posting again.')
    run('INSERT INTO communityPosts (communityId, userId, text, createdAt) VALUES (?, ?, ?, ?)', row.id, user.id, text, Date.now())
  },
  'delete-post'(row, user, body) {
    const post = get('SELECT * FROM communityPosts WHERE id = ? AND communityId = ?', Number(body.id) || 0, row.id)
    if (!post) throw new ApiError(404, 'That post is already gone.')
    if (post.userId !== user.id && !canManage(row, user)) throw new ApiError(403, "You can't delete this post.")
    run('DELETE FROM communityPosts WHERE id = ?', post.id)
  },
  edit(row, user, body) {
    if (!canManage(row, user)) throw new ApiError(403, "You can't change this community.")
    run('UPDATE communities SET name = ?, description = ? WHERE id = ?', nameOf(body.name, row.id), aboutOf(body.description), row.id)
  },
  announce(row, user, body) {
    if (!canManage(row, user)) throw new ApiError(403, "You can't change this community.")
    const text = words(body.text, 500, 'Keep the announcement to 500 characters.', 0)
    run('UPDATE communities SET shout = ?, shoutAt = ? WHERE id = ?', text, text ? Date.now() : null, row.id)
  },
  remove(row, user, body) {
    if (!canManage(row, user)) throw new ApiError(403, "You can't remove members.")
    if (Number(body.id) === row.ownerId) throw new ApiError(400, "The owner can't be removed.")
    run('DELETE FROM communityMembers WHERE communityId = ? AND userId = ?', row.id, Number(body.id) || 0)
  },
}

export function setIcon(id, user, data) {
  const row = find(id)
  if (!canManage(row, user)) throw new ApiError(403, "You can't change this community.")
  return transaction(() => {
    const { id: iconId } = storeUpload(user, 'icon', data)
    deleteMedia(row.iconId)
    run('UPDATE communities SET iconId = ? WHERE id = ?', iconId, row.id)
    return mediaOf(iconId)
  })
}
export function deleteCommunity(id) {
  const row = find(id)
  if (row.id === siteCommunity()) throw new ApiError(400, "The site's own community can't be deleted.")
  deleteMedia(row.iconId)
  for (const table of ['communityPosts', 'communityMembers']) run(`DELETE FROM ${table} WHERE communityId = ?`, row.id)
  run('DELETE FROM communities WHERE id = ?', row.id)
  return row
}

export function communitiesApi({ method, pathname, query, body, user }) {
  if (!user) throw new ApiError(401, 'Log in first.')
  const [, id, action] = pathname.match(/^\/api\/ronovi\/communities(?:\/(\d{1,15})(?:\/([a-z-]+))?)?$/) ?? []
  if (method === 'GET') {
    if (!id) return { mine: communitiesOf(user.id), found: searchCommunities((query.get('q') ?? '').trim().slice(0, 50)) }
    const row = find(id)
    if (action === 'posts') return posts(row.id, Number(query.get('before')))
    if (action === 'members') return members(row.id, Math.max(0, Math.trunc(Number(query.get('skip'))) || 0))
    if (!action) {
      const owner = row.ownerId && get('SELECT * FROM users WHERE id = ?', row.ownerId)
      return { ...shape(row), createdAt: row.createdAt, owner: owner ? person(owner) : null, announcement: row.shout ? { text: row.shout, at: row.shoutAt } : null, joined: isMember(row.id, user.id), canManage: canManage(row, user), me: user.id, ...posts(row.id) }
    }
  }
  if (method === 'POST' && !id) return transaction(() => {
    if (get('SELECT COUNT(*) AS n FROM communities WHERE ownerId = ?', user.id).n >= MAX_OWNED) throw new ApiError(400, `You can own up to ${MAX_OWNED} communities.`)
    const name = nameOf(body.name), description = aboutOf(body.description), now = Date.now()
    const created = Number(run('INSERT INTO communities (name, description, ownerId, createdAt) VALUES (?, ?, ?, ?)', name, description, user.id, now).lastInsertRowid)
    run('INSERT INTO communityMembers (communityId, userId, joinedAt) VALUES (?, ?, ?)', created, user.id, now)
    return { id: created }
  })
  if (method === 'POST' && Object.hasOwn(operations, action ?? '')) return transaction(() => { operations[action](find(id), user, body); return {} })
  throw new ApiError(404, 'Not found.')
}
