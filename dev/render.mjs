import { createHash } from 'node:crypto'
import { get, run, transaction } from './db.mjs'
import { ApiError, sameText } from './http.mjs'

// Avatars are drawn by RCCService on a Windows machine. The program in renderer/ asks for work here and sends back the pictures.
const key = process.env.RENDER_KEY ?? ''
export const rendering = key.length >= 32
const DRAWING = 1 // Raise this to have every avatar drawn again.
const MINUTE = 60 * 1000, MAX_TRIES = 3

function requestRender(userId, look) {
  const job = JSON.stringify(look), id = createHash('sha256').update(`${DRAWING}\n${job}`).digest('hex').slice(0, 32)
  transaction(() => {
    run('INSERT OR IGNORE INTO renders (id, job, createdAt) VALUES (?, ?, ?)', id, job, Date.now())
    run('UPDATE users SET renderId = ? WHERE id = ?', id, userId)
    // Looks nobody has anymore: drop the ones still waiting now, and finished pictures after a week.
    run('DELETE FROM renders WHERE id NOT IN (SELECT renderId FROM users WHERE renderId IS NOT NULL) AND (head IS NULL OR createdAt < ?)', Date.now() - 7 * 24 * 60 * MINUTE)
  })
  return id
}

export function renderOf(userId, look) {
  if (!rendering) return null
  const current = get('SELECT r.id, r.job FROM users u JOIN renders r ON r.id = u.renderId WHERE u.id = ?', userId)
  const id = current?.job === JSON.stringify(look) ? current.id : requestRender(userId, look)
  const row = get('SELECT id, tries, head IS NOT NULL AS ready, missing FROM renders WHERE id = ?', id)
  return { id, ready: !!row?.ready, failed: !row?.ready && row?.tries >= MAX_TRIES, missing: JSON.parse(row?.missing ?? '[]') }
}

export const retryRender = userId => run('UPDATE renders SET tries = 0, claimedAt = 0 WHERE head IS NULL AND id = (SELECT renderId FROM users WHERE id = ?)', userId)

export function renderedPicture(pathname) {
  const match = rendering && pathname.match(/^\/avatar\/([0-9a-f]{32})-(head|body)\.png$/)
  const row = match && get(`SELECT ${match[2]} AS picture FROM renders WHERE id = ?`, match[1])
  return row?.picture ? Buffer.from(row.picture, 'base64') : null
}

const isPicture = text => typeof text === 'string' && text.length < 1.5e6 && /^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(text)

// `read` loads the request body, which can be large, so it only runs once the key is checked.
export async function renderApi(req, pathname, read) {
  if (!rendering) throw new ApiError(404, 'Set RENDER_KEY on the site first.')
  if (req.method !== 'POST' || !sameText(req.headers.authorization ?? '', `Bearer ${key}`)) throw new ApiError(401, 'The render key is wrong.')
  if (pathname === '/api/render/next') {
    const now = Date.now()
    const row = get('SELECT id, job FROM renders WHERE head IS NULL AND tries < ? AND claimedAt < ? ORDER BY tries, createdAt LIMIT 1', MAX_TRIES, now - MINUTE)
    if (!row) return { job: null }
    run('UPDATE renders SET claimedAt = ?, tries = tries + 1 WHERE id = ?', now, row.id)
    return { job: { id: row.id, ...JSON.parse(row.job) } }
  }
  if (pathname === '/api/render/done') {
    const body = await read()
    if (!isPicture(body.body) || !isPicture(body.head)) throw new ApiError(400, 'Send two PNG pictures.')
    const missing = (Array.isArray(body.missing) ? body.missing : []).map(Number).filter(Number.isSafeInteger).slice(0, 60)
    run('UPDATE renders SET body = ?, head = ?, missing = ? WHERE id = ?', body.body, body.head, JSON.stringify(missing), String(body.id))
    return {}
  }
  throw new ApiError(404, 'Not found.')
}
