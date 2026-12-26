import { all, get, run, transaction } from './db.mjs'
import { ApiError } from './http.mjs'
import { renderOf, retryRender } from './render.mjs'

export const PARTS = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg']
const SKIN = '#f2c79b', SHIRT = '#a4332f', PANTS = '#2f4a6d'
const defaults = { head: SKIN, torso: SHIRT, leftArm: SKIN, rightArm: SKIN, leftLeg: PANTS, rightLeg: PANTS }

// Accessories stack up to a limit. Everything else replaces what was worn of the same type.
const ACCESSORIES = new Set([8, 41, 42, 43, 44, 45, 46, 47]), MAX_ACCESSORIES = 10
const SINGLE = new Set([2, 11, 12, 17, 18, 27, 28, 29, 30, 31, 64, 65, 66, 67, 68, 69, 70, 71, 72])
export const wearable = type => ACCESSORIES.has(type) || SINGLE.has(type)

const colorsOf = userId => ({ ...defaults, ...JSON.parse(get('SELECT avatar FROM users WHERE id = ?', userId)?.avatar ?? '{}') })
const item = row => ({ id: row.itemId, name: row.name, assetType: row.assetType, creatorName: row.creatorName })
const wornBy = userId => all("SELECT * FROM inventory WHERE userId = ? AND itemType = 'Asset' AND worn = 1 ORDER BY createdAt, itemId", userId).map(item)

export function avatarApi({ method, pathname, body, user }) {
  const match = pathname.match(/^\/api\/ronovi\/avatar(?:\/(\d{1,15}))?$/)
  if (!match) return
  if (!user) throw new ApiError(401, 'Log in first.')
  if (method === 'POST' && !match[1]) return save(user, body)
  if (method !== 'GET') throw new ApiError(405, 'Method not allowed.')
  const id = Number(match[1] ?? user.id)
  if (!get('SELECT 1 FROM users WHERE id = ?', id)) throw new ApiError(404, 'Player not found.')
  const shown = { colors: colorsOf(id), worn: wornBy(id), picture: pictureState(id) }
  if (match[1]) return shown
  const owned = all("SELECT * FROM inventory WHERE userId = ? AND itemType = 'Asset' ORDER BY createdAt DESC, itemId LIMIT 500", id).filter(row => wearable(row.assetType))
  return { ...shown, owned: owned.map(item) }
}

function save(user, body) {
  const colors = {}
  for (const part of PARTS) {
    const color = body.colors?.[part]
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new ApiError(400, 'Pick a color for every body part.')
    colors[part] = color.toLowerCase()
  }
  if (!Array.isArray(body.worn) || body.worn.length > 60) throw new ApiError(400, 'Invalid items.')
  const ids = [...new Set(body.worn.map(Number))]
  const saved = transaction(() => {
    const seen = new Set()
    let accessories = 0
    for (const id of ids) {
      const row = get("SELECT assetType FROM inventory WHERE userId = ? AND itemType = 'Asset' AND itemId = ?", user.id, id)
      if (!row) throw new ApiError(400, "You don't own one of these items.")
      if (ACCESSORIES.has(row.assetType) ? ++accessories > MAX_ACCESSORIES : !SINGLE.has(row.assetType) || seen.has(row.assetType))
        throw new ApiError(400, ACCESSORIES.has(row.assetType) ? `You can wear up to ${MAX_ACCESSORIES} accessories.` : "These items can't be worn together.")
      seen.add(row.assetType)
    }
    run('UPDATE inventory SET worn = 0 WHERE userId = ?', user.id)
    for (const id of ids) run("UPDATE inventory SET worn = 1 WHERE userId = ? AND itemType = 'Asset' AND itemId = ?", user.id, id)
    run('UPDATE users SET avatar = ? WHERE id = ?', JSON.stringify(colors), user.id)
    return { colors, worn: wornBy(user.id) }
  })
  retryRender(user.id)
  return { ...saved, picture: pictureState(user.id) }
}

const shade = (hex, amount) => '#' + [1, 3, 5].map(at => Math.round(parseInt(hex.slice(at, at + 2), 16) * amount).toString(16).padStart(2, '0')).join('')

// Pictures change address with the look, so browsers can keep them. The drawing below stands in until RCCService has drawn the avatar.
const look = userId => ({ colors: colorsOf(userId), items: wornBy(userId).map(({ id, assetType }) => ({ id, type: assetType })) })
function pictureState(userId) {
  const render = renderOf(userId, look(userId))
  return { url: pictureUrl(userId, 'Avatar'), waiting: !!render && !render.ready && !render.failed, missing: render?.missing ?? [] }
}

export function pictureUrl(userId, type) {
  if (userId === -1) return '/brand/mark.png' // Messages from the site itself.
  if (!get('SELECT 1 FROM users WHERE id = ?', userId)) return null
  const part = /head|bust/i.test(type) ? 'head' : 'body', render = renderOf(userId, look(userId))
  if (render?.ready) return `/avatar/${render.id}-${part}.png`
  const colors = colorsOf(userId)
  return `/avatar/${part}-${PARTS.map(part => colors[part].slice(1)).join('')}.svg`
}
export function picture(pathname) {
  const match = pathname.match(/^\/avatar\/(head|body)-([0-9a-f]{36})\.svg$/)
  if (!match) return null
  const color = Object.fromEntries(PARTS.map((part, i) => [part, '#' + match[2].slice(i * 6, i * 6 + 6)]))
  const box = (x, y, width, height, fill, radius = 5) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}"/><rect x="${x + width * 0.8}" y="${y}" width="${width * 0.2}" height="${height}" rx="${radius}" fill="${shade(fill, 0.86)}"/>`
  const body = box(62, 62, 76, 72, color.torso) + box(24, 62, 36, 72, color.rightArm) + box(140, 62, 36, 72, color.leftArm)
    + box(62, 136, 37, 62, color.rightLeg) + box(101, 136, 37, 62, color.leftLeg)
    + box(77, 12, 46, 48, color.head, 13)
    + '<ellipse cx="91" cy="31" rx="3" ry="5" fill="#1b1b1b"/><ellipse cx="109" cy="31" rx="3" ry="5" fill="#1b1b1b"/><path d="M87 42q13 11 26 0" fill="none" stroke="#1b1b1b" stroke-width="3" stroke-linecap="round"/>'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${match[1] === 'head' ? '52 0 96 96' : '0 0 200 210'}">${body}</svg>`
}
