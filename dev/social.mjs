import { all, get, run, transaction } from './db.mjs'
import { ApiError } from './http.mjs'
import { validDisplayName } from './accounts.mjs'
import { page, publicUser } from './shapes.mjs'

const SEARCH_SIZE = 20, MAX_FRIENDS = 1000
const count = (sql, ...args) => get(`SELECT COUNT(*) AS n FROM ${sql}`, ...args).n
const iso = at => new Date(at).toISOString()

function signedIn(user) {
  if (!user) throw new ApiError(401, 'Log in first.')
  return user
}
function player(id) {
  const found = get('SELECT * FROM users WHERE id = ?', Number(id))
  if (!found) throw new ApiError(404, 'Player not found.', 1)
  return found
}
function own(user, id) {
  if (signedIn(user).id !== Number(id)) throw new ApiError(403, 'You can only change your own account.')
}

export function searchPlayers(text, skip = 0) {
  const query = text.trim().slice(0, 50)
  if (!query) return []
  const like = `%${query.replace(/[\\%_]/g, '\\$&')}%`
  return all(`SELECT * FROM users WHERE username LIKE ? ESCAPE '\\' OR displayName LIKE ? ESCAPE '\\'
    ORDER BY username = ? DESC, LENGTH(username), id LIMIT ? OFFSET ?`, like, like, query, SEARCH_SIZE + 1, skip)
}

function search({ query }) {
  const text = query.get('searchQuery') ?? ''
  if ((query.get('verticalType') ?? '').toLowerCase() !== 'user')
    return { searchResults: [], nextPageToken: '', filteredSearchQuery: text, vertical: 'Game', sorts: null, paginationMethod: null }
  const skip = Math.min(Math.max(Number.parseInt(query.get('pageToken')) || 0, 0), 1e6)
  const found = searchPlayers(text, skip)
  const contents = found.slice(0, SEARCH_SIZE).map(u => ({
    username: u.username, displayName: u.displayName, previousUsernames: null, isPreviousUsernameMatch: false, hasVerifiedBadge: !!u.verified, contentType: 'User', contentId: u.id, defaultLayoutData: null,
  }))
  return {
    searchResults: contents.length ? [{ contentGroupType: 'User', contents, topicId: '' }] : [],
    nextPageToken: found.length > SEARCH_SIZE ? String(skip + SEARCH_SIZE) : '', filteredSearchQuery: text, vertical: 'User', sorts: null, paginationMethod: 'Scroll',
  }
}

const areFriends = (a, b) => !!get('SELECT 1 FROM friends WHERE userId = ? AND friendId = ?', a, b)
const requested = (from, to) => !!get('SELECT 1 FROM friendRequests WHERE fromId = ? AND toId = ?', from, to)
const follows = (a, b) => !!get('SELECT 1 FROM follows WHERE followerId = ? AND followeeId = ?', a, b)

function friendStatus(viewerId, id) {
  if (areFriends(viewerId, id)) return 'Friends'
  if (requested(viewerId, id)) return 'RequestSent'
  return requested(id, viewerId) ? 'RequestReceived' : 'NotFriends'
}

const clearRequests = (a, b) => run('DELETE FROM friendRequests WHERE (fromId = ? AND toId = ?) OR (fromId = ? AND toId = ?)', a, b, b, a)

const actions = {
  'request-friendship'(user, target) {
    if (areFriends(user.id, target.id)) throw new ApiError(400, "You're already friends.", 5)
    if (requested(target.id, user.id)) return actions['accept-friend-request'](user, target)
    if (!target.acceptsRequests) throw new ApiError(400, "This player isn't accepting friend requests.", 5)
    run('INSERT OR IGNORE INTO friendRequests VALUES (?, ?, ?)', user.id, target.id, Date.now())
    return { success: true, isCaptchaRequired: false }
  },
  'accept-friend-request'(user, target) {
    if (!requested(target.id, user.id)) throw new ApiError(400, 'That friend request no longer exists.', 10)
    for (const id of [user.id, target.id])
      if (count('friends WHERE userId = ?', id) >= MAX_FRIENDS) throw new ApiError(400, 'One of you has reached the friend limit.', 11)
    clearRequests(user.id, target.id)
    run('INSERT OR IGNORE INTO friends VALUES (?, ?), (?, ?)', user.id, target.id, target.id, user.id)
    return { success: true }
  },
  'decline-friend-request'(user, target) {
    run('DELETE FROM friendRequests WHERE fromId = ? AND toId = ?', target.id, user.id)
    return {}
  },
  unfriend(user, target) {
    run('DELETE FROM friends WHERE (userId = ? AND friendId = ?) OR (userId = ? AND friendId = ?)', user.id, target.id, target.id, user.id)
    clearRequests(user.id, target.id)
    return {}
  },
  follow(user, target) {
    run('INSERT OR IGNORE INTO follows VALUES (?, ?, ?)', user.id, target.id, Date.now())
    return { success: true }
  },
  unfollow(user, target) {
    run('DELETE FROM follows WHERE followerId = ? AND followeeId = ?', user.id, target.id)
    return {}
  },
}

const LISTS = {
  friends: 'users u JOIN friends f ON f.friendId = u.id WHERE f.userId = ?',
  followers: 'users u JOIN follows f ON f.followerId = u.id WHERE f.followeeId = ?',
  followings: 'users u JOIN follows f ON f.followeeId = u.id WHERE f.followerId = ?',
}
const listed = (kind, id, limit = 200, skip = 0) => all(`SELECT u.* FROM ${LISTS[kind]} ORDER BY u.username LIMIT ? OFFSET ?`, id, limit, skip)

function profile({ user, body }) {
  const found = body.profileType === 'User' && get('SELECT * FROM users WHERE id = ?', Number(body.profileId) || 0)
  if (!found) return
  const self = user?.id === found.id
  const status = user && !self ? friendStatus(user.id, found.id) : 'None'
  const buttons = self ? ['EditProfile'] : { Friends: ['Unfriend'], RequestSent: ['PendingFriendRequest'], RequestReceived: ['AcceptFriendRequest', 'IgnoreFriendRequest'], NotFriends: ['AddFriend'] }[status] ?? []
  const contextual = self || !user ? [] : [follows(user.id, found.id) ? 'Unfollow' : 'Follow']
  return {
    profileType: 'User', profileId: String(found.id), componentOrdering: ['UserProfileHeader', 'Actions', 'About'],
    components: {
      UserProfileHeader: {
        userId: found.id, isPremium: false, isRobloxPlus: false, isVerified: !!found.verified, isRobloxAdmin: false,
        names: { primaryName: found.displayName, username: found.username, displayName: found.displayName },
        counts: {
          friendsCount: count(LISTS.friends, found.id), followersCount: count(LISTS.followers, found.id), followingsCount: count(LISTS.followings, found.id), mutualFriendsCount: 0,
          isFriendsCountEnabled: true, isFollowersCountEnabled: true, isFollowingsCountEnabled: true, isMutualFriendsCountEnabled: false,
        },
        school: null, contextualInformation: { context: 'None' }, editName: self ? { field: 'DisplayName', value: found.displayName, isEdited: false } : null,
        viewerRelationship: { friendshipStatus: status, trustedFriendStatus: 'NotEligible' },
      },
      Actions: { buttons: buttons.map(type => ({ type })), contextual: contextual.map(type => ({ type })) },
      About: { name: found.displayName, description: found.about, socialLinks: null, nameHistory: [], joinDateTime: iso(found.createdAt) },
    },
  }
}

function describe({ user, body }) {
  const text = String(body.description ?? '').trim()
  if (text.length > 1000) throw new ApiError(400, 'Keep your bio to 1,000 characters.')
  run('UPDATE users SET about = ? WHERE id = ?', text, signedIn(user).id)
  return { description: text }
}
function displayName(user, id, wanted) {
  own(user, id)
  const name = String(wanted ?? '').trim()
  if (!validDisplayName(name)) throw new ApiError(400, 'Display name is not valid.', 2)
  return name
}

export const socialRoutes = [
  ['GET', /^\/_h\/apis\/search-api\/omni-search$/, search],
  ['POST', /^\/_h\/apis\/profile-platform-api\/v1\/profiles\/get$/, profile],
  ['POST', /^\/_h\/friends\/v1\/users\/(\d+)\/(request-friendship|accept-friend-request|decline-friend-request|unfriend|follow|unfollow)$/, ({ user, match }) => {
    signedIn(user)
    return transaction(() => {
      const target = player(match[1])
      if (target.id === user.id) throw new ApiError(400, "You can't do that to yourself.", 7)
      return actions[match[2]](user, target)
    })
  }],
  ['POST', /^\/_h\/friends\/v1\/user\/friend-requests\/decline-all$/, ({ user }) => {
    run('DELETE FROM friendRequests WHERE toId = ?', signedIn(user).id)
    return {}
  }],
  ['POST', /^\/_h\/friends\/v1\/user\/following-exists$/, ({ user, body }) => ({
    followings: (Array.isArray(body.targetUserIds) ? body.targetUserIds : []).slice(0, 100).map(Number).filter(Number.isSafeInteger)
      .map(id => ({ userId: id, isFollowing: follows(signedIn(user).id, id), isFollowed: follows(id, user.id) })),
  })],
  ['GET', /^\/_h\/friends\/v1\/metadata$/, ({ query }) => {
    const found = player(query.get('targetUserId'))
    return {
      isFriendsFilterBarEnabled: false, isFriendsPageSortExperimentEnabled: false, isFriendsUserDataStoreCacheEnabled: false, frontendFriendsUserDataStoreCacheTTLInMS: 0,
      isSortFriendsInApiExperimentEnabled: false, userName: found.username, displayName: found.displayName,
    }
  }],
  ['GET', /^\/_h\/friends\/v1\/(?:user\/friend-requests|my\/new-friend-requests)\/count$/, ({ user }) => ({ count: count('friendRequests WHERE toId = ?', signedIn(user).id) })],
  ['DELETE', /^\/_h\/friends\/v1\/my\/new-friend-requests$/, () => ({})],
  ['GET', /^\/_h\/friends\/v1\/my\/friends\/requests$/, ({ user }) => page(all(`SELECT u.*, r.createdAt AS sentAt FROM friendRequests r JOIN users u ON u.id = r.fromId
    WHERE r.toId = ? ORDER BY r.createdAt DESC LIMIT 200`, signedIn(user).id)
    .map(u => ({ ...publicUser(u), friendRequest: { senderId: u.id, senderNickname: '', sentAt: iso(u.sentAt), sourceUniverseId: null, originSourceType: 'PlayerSearch' }, mutualFriendsList: [] })))],
  ['GET', /^\/_h\/friends\/v1\/users\/(\d+)\/(friends|followers|followings)\/count$/, ({ match }) => ({ count: count(LISTS[match[2]], player(match[1]).id) })],
  ['GET', /^\/_h\/friends\/v1\/users\/(\d+)\/friends\/find$/, ({ match, query }) => {
    const limit = Math.min(Math.max(Number(query.get('limit')) || 50, 1), 200), skip = Math.max(Number.parseInt(query.get('cursor')) || 0, 0)
    const found = listed('friends', player(match[1]).id, limit + 1, skip)
    const more = found.length > limit
    return { PreviousCursor: skip ? String(Math.max(0, skip - limit)) : null, PageItems: found.slice(0, limit).map(u => ({ id: u.id })), NextCursor: more ? String(skip + limit) : null, HasMore: more }
  }],
  ['GET', /^\/_h\/friends\/v1\/users\/(\d+)\/friends\/statuses$/, ({ user, match, query }) => {
    own(user, match[1])
    const ids = [...query.getAll('userIds'), ...query.getAll('userIds[]')].flatMap(v => v.split(',')).map(Number).filter(id => Number.isSafeInteger(id) && id > 0)
    return { data: ids.slice(0, 100).map(id => ({ id, status: friendStatus(user.id, id) })) }
  }],
  ['GET', /^\/_h\/friends\/v1\/users\/\d+\/friends\/(?:online|recommendations)$/, () => page()],
  ['GET', /^\/_h\/friends\/v1\/users\/(\d+)\/(friends|followers|followings)$/, ({ match }) => page(listed(match[2], player(match[1]).id).map(publicUser))],
  ['GET', /^\/_h\/(?:users|accountinformation)\/v1\/description$/, ({ user }) => ({ description: signedIn(user).about })],
  ['POST', /^\/_h\/(?:users|accountinformation)\/v1\/description$/, describe],
  ['GET', /^\/_h\/users\/v1\/users\/(\d+)\/display-names\/validate$/, ({ user, match, query }) => {
    displayName(user, match[1], query.get('displayName'))
    return {}
  }],
  ['PATCH', /^\/_h\/users\/v1\/users\/(\d+)\/display-names$/, ({ user, match, body }) => {
    run('UPDATE users SET displayName = ? WHERE id = ?', displayName(user, match[1], body.newDisplayName), user.id)
    return {}
  }],
]
