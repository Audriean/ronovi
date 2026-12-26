import { createHash } from 'node:crypto'
import { all, get, getMeta, run, setMeta, transaction } from './db.mjs'
import { ApiError, sameText } from './http.mjs'

// Avatars are drawn by RCCService. The program in renderer/ asks for work here and sends back the pictures.
const key = process.env.RENDER_KEY ?? ''
export const rendering = key.length >= 32
const DRAWING = 2 // Raise this to have every avatar drawn again.
const FRAMES = 24
const SECOND = 1000, MINUTE = 60 * SECOND, MAX_TRIES = 3
const NO_SPIN = 0, WANTED = 1, READY = 2

// Requests held open until there is work, or until a picture arrives. Everything runs in one process, so memory is enough.
const listeners = { work: new Set(), picture: new Set() }
const announce = kind => { for (const wake of [...listeners[kind]]) wake() }
const wait = (kind, ms) => new Promise(done => {
  const finish = () => { clearTimeout(timer); listeners[kind].delete(finish); done() }
  const timer = setTimeout(finish, ms)
  listeners[kind].add(finish)
})
async function until(kind, ms, check) {
  const end = Date.now() + ms
  for (;;) {
    const found = check(), left = end - Date.now()
    if (found || left <= 0) return found
    await wait(kind, left)
  }
}

run('UPDATE users SET shownId = renderId WHERE shownId IS NULL AND renderId IN (SELECT id FROM renders WHERE head IS NOT NULL)')

export function requestRender(look) {
  const job = JSON.stringify(look), id = createHash('sha256').update(`${DRAWING}\n${job}`).digest('hex').slice(0, 32)
  if (run('INSERT OR IGNORE INTO renders (id, job, createdAt) VALUES (?, ?, ?)', id, job, Date.now()).changes) announce('work')
  return id
}
const TODO = '(head IS NULL OR redo = 1)'
const isReady = id => !!get(`SELECT 1 FROM renders WHERE id = ? AND NOT ${TODO}`, id)

// The last finished picture stays in use until the next one is drawn.
function setLook(userId, look) {
  return transaction(() => {
    const id = requestRender(look)
    run('UPDATE users SET renderId = ?, shownId = CASE WHEN ? THEN ? ELSE shownId END WHERE id = ?', id, Number(isReady(id)), id, userId)
    prune()
    announce('picture')
    return id
  })
}
function prune() {
  const used = 'SELECT renderId FROM users WHERE renderId IS NOT NULL UNION SELECT shownId FROM users WHERE shownId IS NOT NULL UNION SELECT renderId FROM outfits WHERE renderId IS NOT NULL'
  run(`DELETE FROM renders WHERE id NOT IN (${used}) AND (head IS NULL OR createdAt < ?)`, Date.now() - 7 * 24 * 60 * MINUTE)
  run('DELETE FROM renderFrames WHERE renderId NOT IN (SELECT id FROM renders)')
}

export function renderOf(userId, look) {
  if (!rendering) return null
  const current = get('SELECT u.shownId, r.id, r.job FROM users u LEFT JOIN renders r ON r.id = u.renderId WHERE u.id = ?', userId)
  const wanted = JSON.stringify(look)
  const id = current?.id && current.job === wanted && current.id === createHash('sha256').update(`${DRAWING}\n${wanted}`).digest('hex').slice(0, 32) ? current.id : setLook(userId, look)
  const row = get(`SELECT tries, NOT ${TODO} AS ready, missing FROM renders WHERE id = ?`, id)
  const shown = get('SELECT r.id, r.drawnAt FROM users u JOIN renders r ON r.id = u.shownId WHERE u.id = ?', userId)
  return { id, shown: shown ?? null, ready: !!row?.ready, failed: !row?.ready && row?.tries >= MAX_TRIES, missing: JSON.parse(row?.missing ?? '[]') }
}
// Ends early when the player picks yet another look.
export const waitForRender = (userId, id) => until('picture', 20 * SECOND, () => isReady(id) || get('SELECT renderId FROM users WHERE id = ?', userId)?.renderId !== id)

export function retryRender(userId) {
  run('UPDATE renders SET tries = 0, claimedAt = 0 WHERE (head IS NULL OR redo = 1) AND id = (SELECT renderId FROM users WHERE id = ?)', userId)
  announce('work')
}
export function redraw(userId) {
  run('UPDATE renders SET tries = 0, claimedAt = 0, redo = 1, spin = 0, spinTries = 0 WHERE id = (SELECT renderId FROM users WHERE id = ?)', userId)
  announce('work')
}
// For when the program can suddenly get more items, for example with a new Roblox key.
function redrawIncomplete() {
  run("UPDATE renders SET tries = 0, claimedAt = 0, redo = 1, spin = 0, spinTries = 0 WHERE missing != '[]' AND id IN (SELECT renderId FROM users)")
}
export function retryAll() {
  const { changes } = run(`UPDATE renders SET tries = 0, claimedAt = 0 WHERE ${TODO} AND tries >= ?`, MAX_TRIES)
  announce('work')
  return changes
}

// The turning view is only drawn for avatars somebody turns.
export async function spinOf(userId) {
  const id = rendering && get('SELECT shownId FROM users WHERE id = ?', userId)?.shownId
  if (!id) return { url: null }
  const state = () => get('SELECT spin, spinTries FROM renders WHERE id = ?', id)
  if (state()?.spin === NO_SPIN) {
    run('UPDATE renders SET spin = ?, spinTries = 0, claimedAt = 0 WHERE id = ?', WANTED, id)
    announce('work')
  }
  const ready = await until('picture', 20 * SECOND, () => state()?.spin === READY)
  const drawnAt = ready && get('SELECT drawnAt FROM renders WHERE id = ?', id).drawnAt
  return { url: ready ? `/avatar/${id}-spin.json?${drawnAt}` : null, waiting: !ready && state()?.spinTries < MAX_TRIES }
}

export function renderedPicture(pathname) {
  const match = rendering && pathname.match(/^\/avatar\/([0-9a-f]{32})-(?:(head|body)\.png|spin\.json)$/)
  if (!match) return null
  if (!match[2]) {
    const frames = all('SELECT picture FROM renderFrames WHERE renderId = ? ORDER BY n', match[1])
    return frames.length ? { type: 'application/json', body: JSON.stringify(frames.map(frame => frame.picture)) } : null
  }
  const row = get(`SELECT ${match[2]} AS picture FROM renders WHERE id = ?`, match[1])
  return row?.picture ? { type: 'image/png', body: Buffer.from(row.picture, 'base64') } : null
}

export function renderStatus() {
  const count = where => get(`SELECT COUNT(*) AS n FROM renders WHERE ${where}`).n, seen = Number(getMeta('rendererSeen') ?? 0)
  return {
    configured: rendering, seen, connected: rendering && Date.now() - seen < 70 * SECOND, waiting: count(`${TODO} AND tries < ${MAX_TRIES}`), failed: count(`${TODO} AND tries >= ${MAX_TRIES}`), drawn: count('head IS NOT NULL'),
    seconds: Number(getMeta('rendererSeconds') ?? 0),
  }
}

function claim(spins) {
  const now = Date.now()
  const row = get(`SELECT id, job FROM renders WHERE ${TODO} AND tries < ? AND claimedAt < ? ORDER BY tries, createdAt DESC LIMIT 1`, MAX_TRIES, now - MINUTE)
  if (row) {
    run('UPDATE renders SET claimedAt = ?, tries = tries + 1 WHERE id = ?', now, row.id)
    return { id: row.id, ...JSON.parse(row.job) }
  }
  const spin = spins && get('SELECT id, job FROM renders WHERE head IS NOT NULL AND spin = ? AND spinTries < ? AND claimedAt < ? LIMIT 1', WANTED, MAX_TRIES, now - MINUTE)
  if (!spin) return null
  run('UPDATE renders SET claimedAt = ?, spinTries = spinTries + 1 WHERE id = ?', now, spin.id)
  return { id: spin.id, frames: FRAMES, ...JSON.parse(spin.job) }
}

const isPicture = text => typeof text === 'string' && text.length < 1.5e6 && /^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(text)

// `read` loads the request body, which can be large, so it only runs once the key is checked.
export async function renderApi(req, pathname, read) {
  if (!rendering) throw new ApiError(404, 'Set RENDER_KEY on the site first.')
  if (req.method !== 'POST' || !sameText(req.headers.authorization ?? '', `Bearer ${key}`)) throw new ApiError(401, 'The render key is wrong.')
  const body = await read()
  if (pathname === '/api/render/next') {
    setMeta('rendererSeen', String(Date.now()))
    // The first version of the program can't draw the turning view and asks again by itself.
    const current = Number(body.version) >= 2
    if (body.again === true) redrawIncomplete()
    const job = await until('work', current ? 25 * SECOND : 0, () => claim(current))
    return { job: job || null }
  }
  if (pathname === '/api/render/done') {
    const id = String(body.id)
    if (Array.isArray(body.frames)) {
      if (body.frames.length !== FRAMES || !body.frames.every(isPicture)) throw new ApiError(400, `Send ${FRAMES} PNG pictures.`)
      transaction(() => {
        if (!run('UPDATE renders SET spin = ?, claimedAt = 0 WHERE id = ?', READY, id).changes) return
        body.frames.forEach((picture, n) => run('INSERT OR REPLACE INTO renderFrames (renderId, n, picture) VALUES (?, ?, ?)', id, n, picture))
      })
    } else {
      if (!isPicture(body.body) || !isPicture(body.head)) throw new ApiError(400, 'Send two PNG pictures.')
      const missing = (Array.isArray(body.missing) ? body.missing : []).map(Number).filter(Number.isSafeInteger).slice(0, 60)
      transaction(() => {
        run('UPDATE renders SET body = ?, head = ?, missing = ?, claimedAt = 0, redo = 0, drawnAt = ? WHERE id = ?', body.body, body.head, JSON.stringify(missing), Date.now(), id)
        run('UPDATE users SET shownId = renderId WHERE renderId = ?', id)
      })
      if (Number(body.seconds) > 0) setMeta('rendererSeconds', String(Math.min(Number(body.seconds), 600)))
    }
    announce('picture')
    return {}
  }
  throw new ApiError(404, 'Not found.')
}
