import { randomBytes } from 'node:crypto'
import { all, get, run, transaction } from './db.mjs'
import { ApiError } from './http.mjs'

// Pictures and videos that players upload. They're stored in pieces because a Cloudflare database row can't pass 2 MB.
const CHUNK = 1024 * 1024
const text = (data, from, to) => Buffer.from(data.buffer, data.byteOffset + from, to - from).toString('latin1')
const kinds = [
  ['image/png', data => text(data, 0, 8) === '\x89PNG\r\n\x1a\n'],
  ['image/gif', data => /^GIF8[79]a$/.test(text(data, 0, 6))],
  ['image/jpeg', data => text(data, 0, 3) === '\xff\xd8\xff'],
  ['image/webp', data => text(data, 0, 4) === 'RIFF' && text(data, 8, 12) === 'WEBP'],
  ['image/avif', data => text(data, 4, 8) === 'ftyp' && /^avi[fs]/.test(text(data, 8, 12))],
  ['video/mp4', data => text(data, 4, 8) === 'ftyp' && /^(isom|iso\d|mp4\d|avc1|M4V |MSNV|dash|qt  )/.test(text(data, 8, 12))],
]
const MB = 1024 * 1024
const PICTURE = 8 * MB, VIDEO = 25 * MB
export const uploadLimit = user => user.isStaff ? VIDEO : PICTURE

export async function readUpload(req, limit) {
  const tooLarge = () => new ApiError(413, `Files can be up to ${limit / MB} MB.`)
  if (Number(req.headers['content-length']) > limit) throw tooLarge()
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw tooLarge()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

// The file's own bytes decide what it is, not the name or type the browser sends.
export function storeUpload(user, purpose, data) {
  const type = data.length > 32 && kinds.find(([, matches]) => matches(data))?.[0]
  if (!type) throw new ApiError(400, 'Choose a PNG, JPG, GIF, WebP or AVIF picture.')
  if (type === 'video/mp4') {
    if (!user.isStaff) throw new ApiError(403, 'Only Rovix staff can use videos.')
    if (purpose !== 'background') throw new ApiError(400, 'Choose a picture.')
  } else if (data.length > PICTURE) throw new ApiError(413, `Pictures can be up to ${PICTURE / MB} MB.`)
  const id = randomBytes(16).toString('hex')
  run('INSERT INTO media (id, userId, purpose, type, size, createdAt) VALUES (?, ?, ?, ?, ?, ?)', id, user.id, purpose, type, data.length, Date.now())
  for (let n = 0; n * CHUNK < data.length; n++) run('INSERT INTO mediaChunks (mediaId, n, data) VALUES (?, ?, ?)', id, n, data.subarray(n * CHUNK, (n + 1) * CHUNK))
  return { id, type }
}
export function deleteMedia(id) {
  if (!id) return
  run('DELETE FROM mediaChunks WHERE mediaId = ?', id)
  run('DELETE FROM media WHERE id = ?', id)
}

export const mediaOf = id => {
  const row = id && get('SELECT id, type FROM media WHERE id = ?', id)
  return row ? { url: `/media/${row.id}`, video: row.type.startsWith('video/') } : null
}
export const setBackground = (user, data) => transaction(() => {
  const { id } = storeUpload(user, 'background', data)
  removeBackground(user.id)
  run('UPDATE users SET backgroundId = ? WHERE id = ?', id, user.id)
  return mediaOf(id)
})
export function removeBackground(userId) {
  deleteMedia(get('SELECT backgroundId FROM users WHERE id = ?', userId)?.backgroundId)
  run('UPDATE users SET backgroundId = NULL WHERE id = ?', userId)
}

// Safari only plays a video if it can ask for parts of it.
export function serveMedia(pathname, range) {
  const row = get('SELECT * FROM media WHERE id = ?', pathname.match(/^\/media\/([0-9a-f]{32})$/)?.[1] ?? '')
  if (!row) return null
  const headers = { 'Cache-Control': 'private, max-age=86400', 'Accept-Ranges': 'bytes' }
  const [, first, last] = range?.match(/^bytes=(\d*)-(\d*)$/) ?? []
  let from = 0, to = row.size - 1, status = 200
  if (first || last) {
    from = first ? Number(first) : Math.max(0, row.size - Number(last))
    if (first && last) to = Math.min(to, Number(last))
    if (from > to) return { status: 416, type: 'text/plain', body: '', headers: { 'Content-Range': `bytes */${row.size}` } }
    status = 206
    headers['Content-Range'] = `bytes ${from}-${to}/${row.size}`
  }
  const start = Math.floor(from / CHUNK)
  const chunks = all('SELECT data FROM mediaChunks WHERE mediaId = ? AND n BETWEEN ? AND ? ORDER BY n', row.id, start, Math.floor(to / CHUNK)).map(chunk => Buffer.from(chunk.data))
  return { status, type: row.type, body: Buffer.concat(chunks).subarray(from - start * CHUNK, to - start * CHUNK + 1), headers }
}
