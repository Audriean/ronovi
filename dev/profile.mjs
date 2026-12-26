import { all, get, run } from './db.mjs'
import { ApiError } from './http.mjs'
import { pictureState, pictureUrl, wornBy } from './avatar.mjs'
import { averagePrice, findItem, limitedLabel, priceOf, thumbnails } from './catalog.mjs'
import { communitiesOf } from './communities.mjs'
import { effectOf, frameOf, plateOf } from './decorations.mjs'
import { badgesOf, nameFont } from './donators.mjs'
import { mediaOf } from './media.mjs'
import { follows, friendStatus, listed, LISTS } from './social.mjs'

const count = (list, id) => get(`SELECT COUNT(*) AS n FROM ${LISTS[list]}`, id).n
const find = id => {
  const user = get('SELECT * FROM users WHERE id = ?', Number(id))
  if (!user) throw new ApiError(404, 'Player not found.')
  return user
}
// Sessions record their last use every 5 minutes.
export const isOnline = id => !!get('SELECT 1 FROM sessions WHERE userId = ? AND lastSeen > ?', id, Date.now() - 7 * 60 * 1000)
export const discordPicture = user => user.discordAvatar && `/cdn/discord/avatars/${user.discordId}/${user.discordAvatar}.png`
export const person = user => ({ id: user.id, username: user.username, displayName: user.displayName, verified: !!user.verified, online: isOnline(user.id), head: pictureUrl(user.id, 'Headshot'), frame: frameOf(user) })

function profile(viewer, user) {
  const own = viewer.id === user.id
  return {
    id: user.id, username: user.username, displayName: user.displayName, verified: !!user.verified, about: user.about, status: user.status, joined: user.createdAt, own, online: isOnline(user.id),
    font: nameFont(user), badges: badgesOf(user).filter(badge => badge.shown).map(({ name, image }) => ({ name, image })),
    discord: user.showDiscord && user.discordName ? { name: user.discordName, picture: discordPicture(user) } : null,
    background: mediaOf(user.backgroundId), frame: frameOf(user), plate: plateOf(user), effect: effectOf(user), picture: pictureState(user.id),
    counts: { friends: count('friends', user.id), followers: count('followers', user.id), following: count('followings', user.id) },
    friendship: own ? null : friendStatus(viewer.id, user.id), following: !own && follows(viewer.id, user.id),
    friends: listed('friends', user.id, 12).map(person), communities: communitiesOf(user.id),
  }
}

// Prices and pictures come from Roblox, so they load after the rest of the profile.
async function items(user) {
  const rows = (table, limit) => all(`SELECT itemType, itemId, name FROM ${table} WHERE userId = ? ORDER BY createdAt DESC, itemId LIMIT ?`, user.id, limit)
  const worn = wornBy(user.id).map(({ id, name }) => ({ itemType: 'Asset', itemId: id, name })), favorites = rows('favorites', 12), owned = rows('inventory', 150)
  const known = new Map(), every = [...worn, ...favorites, ...owned], waiting = [...new Map(every.map(row => [row.itemType + row.itemId, row])).values()]
  // A few at a time, because Roblox limits how fast it can be asked.
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let row; row = waiting.pop();) known.set(row.itemType + row.itemId, await findItem(row.itemType, row.itemId).catch(() => null))
  }))
  const limited = owned.filter(row => limitedLabel(known.get(row.itemType + row.itemId) ?? {}))
  const values = await Promise.all(limited.filter(row => row.itemType === 'Asset').slice(0, 40).map(row => averagePrice(row.itemId)))
  const collections = limited.slice(0, 12), shown = [...worn, ...favorites, ...collections]
  const pictures = await thumbnails(shown.map(row => ({ type: row.itemType === 'Bundle' ? 'BundleThumbnail' : 'Asset', targetId: row.itemId, size: '420x420' })))
  const shape = (row, i) => {
    const item = known.get(row.itemType + row.itemId)
    return { id: row.itemId, type: row.itemType, name: row.name, price: item ? priceOf(item) : undefined, label: item ? limitedLabel(item) : null, picture: pictures[i]?.imageUrl ?? null }
  }
  const cards = shown.map(shape)
  return { worn: cards.slice(0, worn.length), favorites: cards.slice(worn.length, worn.length + favorites.length), collections: cards.slice(worn.length + favorites.length), rap: values.reduce((sum, value) => sum + value, 0) }
}

export function profileApi({ method, pathname, user, body }) {
  if (!user) throw new ApiError(401, 'Log in first.')
  if (method === 'POST' && pathname === '/api/ronovi/profile/status') {
    const status = String(body.status ?? '').trim().replace(/\s+/g, ' ')
    if (status.length > 60) throw new ApiError(400, 'Keep your status to 60 characters.')
    run('UPDATE users SET status = ? WHERE id = ?', status, user.id)
    return { status }
  }
  const [, id, part] = pathname.match(/^\/api\/ronovi\/profile\/(\d{1,15})(\/items)?$/) ?? []
  if (method !== 'GET' || !id) throw new ApiError(404, 'Not found.')
  return part ? items(find(id)) : profile(user, find(id))
}

// The My Friends page: one list at a time, with everything a card shows.
export function friendsApi({ user, query }) {
  if (!user) throw new ApiError(401, 'Log in first.')
  const owner = find(query.get('id') || user.id), own = owner.id === user.id, kind = query.get('list') ?? 'friends'
  const requests = own ? get('SELECT COUNT(*) AS n FROM friendRequests WHERE toId = ?', user.id).n : 0
  let people
  if (kind === 'requests' && own) people = all('SELECT u.* FROM friendRequests r JOIN users u ON u.id = r.fromId WHERE r.toId = ? ORDER BY r.createdAt DESC LIMIT 200', user.id)
  else if (Object.hasOwn(LISTS, kind)) people = listed(kind, owner.id, 200)
  else throw new ApiError(404, 'Not found.')
  return { own, name: owner.displayName, requests, counts: { friends: count('friends', owner.id), followings: count('followings', owner.id), followers: count('followers', owner.id) }, people: people.map(person) }
}
