import { all, get, run } from './db.mjs'
import { ApiError } from './http.mjs'
import { publicUser } from './shapes.mjs'

const MAX_SUBJECT = 256, MAX_BODY = 10000
// Every message comes from the site itself. The page's own scripts have no way for players to write one.
const SITE = { id: -1, name: 'Rovix', displayName: 'Rovix', hasVerifiedBadge: true }

export function sendFromSite(userId, subject, body) {
  const now = Date.now()
  run('INSERT INTO messages (userId, subject, body, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)', userId, subject, body, now, now)
}
export const welcome = userId => sendFromSite(userId, 'Welcome to Rovix!',
  "Hello, and welcome!\n\nBefore you start exploring, take a minute to review your account's security settings under Settings.\n\nHave fun, and be kind to everyone you meet.")

// Players who joined before messages existed get their welcome once.
if (run('INSERT OR IGNORE INTO meta VALUES (?, ?)', 'welcomed', '1').changes) for (const { id } of all('SELECT id FROM users')) welcome(id)

export function messageText(body) {
  const subject = String(body.subject ?? '').trim(), text = String(body.body ?? '').trim()
  if (!subject || subject.length > MAX_SUBJECT) throw new ApiError(400, `The subject needs 1 to ${MAX_SUBJECT} characters.`)
  if (!text || text.length > MAX_BODY) throw new ApiError(400, `The message needs 1 to ${MAX_BODY.toLocaleString('en')} characters.`)
  return { subject, text }
}

const html = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`).replace(/\r?\n/g, ' <br />')
const shape = message => ({
  id: message.id, sender: SITE, recipient: publicUser(get('SELECT * FROM users WHERE id = ?', message.userId)), subject: message.subject, body: html(message.body),
  created: new Date(message.createdAt).toISOString(), updated: new Date(message.updatedAt).toISOString(),
  isRead: !!message.isRead, isSystemMessage: true, isReportAbuseDisplayed: false,
})

const tabs = { inbox: 'userId = ? AND isArchived = 0', archive: 'userId = ? AND isArchived = 1' }
function list(user, query) {
  const size = Math.min(Math.max(Math.trunc(Number(query.get('pageSize'))) || 20, 1), 100), cursor = query.get('useCursor') === 'true'
  const page = Math.min(Math.max(Math.trunc(Number(cursor ? query.get('pageToken')?.slice(1) ?? 1 : Number(query.get('pageNumber')) + 1)) || 1, 1), 1e6)
  const name = (query.get('messageTab') ?? 'inbox').toLowerCase(), where = Object.hasOwn(tabs, name) ? tabs[name] : '0 = ?'
  const total = get(`SELECT COUNT(*) AS count FROM messages WHERE ${where}`, user.id).count, pages = Math.ceil(total / size)
  const collection = all(`SELECT * FROM messages WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, user.id, size, (page - 1) * size).map(shape)
  const result = { collection, totalCollectionSize: total, totalPages: pages, pageNumber: cursor ? page : page - 1 }
  return !cursor ? result : {
    ...result, pageWindow: Array.from({ length: Math.min(Math.max(pages, 1), 100) }, (_, i) => ({ pageNumber: i + 1, pageToken: `p${i + 1}` })), firstPageToken: 'p1',
    hasMore: page < pages, nextPageToken: page < pages ? `p${page + 1}` : null, previousPageToken: page > 1 ? `p${page - 1}` : null,
  }
}

const changes = { 'mark-read': 'isRead = 1', 'mark-unread': 'isRead = 0', archive: 'isArchived = 1, isRead = 1', unarchive: 'isArchived = 0' }
function change(user, body, name) {
  const ids = [...new Set((Array.isArray(body.messageIds) ? body.messageIds : []).map(Number).filter(Number.isSafeInteger))].slice(0, 100)
  if (!ids.length) throw new ApiError(400, 'No messages specified.', 5)
  const failed = ids.filter(id => !run(`UPDATE messages SET ${changes[name]}, updatedAt = ? WHERE id = ? AND userId = ?`, Date.now(), id, user.id).changes)
  return { failedMessages: failed.map(messageId => ({ messageId, errorMessage: 'The message is invalid.' })) }
}

const base = '^/_h/privatemessages/v1/messages'
export const messageRoutes = [
  ['GET', new RegExp(`${base}$`), ({ user, query }) => user && list(user, query)],
  ['GET', new RegExp(`${base}/unread/count$`), ({ user }) => user && { count: get('SELECT COUNT(*) AS count FROM messages WHERE userId = ? AND isRead = 0 AND isArchived = 0', user.id).count }],
  ['GET', new RegExp(`${base}/(\\d{1,15})$`), ({ user, match }) => {
    if (!user) return
    const message = get('SELECT * FROM messages WHERE id = ? AND userId = ?', Number(match[1]), user.id)
    if (!message) throw new ApiError(400, 'The message is invalid.', 1)
    return shape(message)
  }],
  ['POST', new RegExp(`${base}/(mark-read|mark-unread|archive|unarchive)$`), ({ user, body, match }) => user && change(user, body, match[1])],
]
