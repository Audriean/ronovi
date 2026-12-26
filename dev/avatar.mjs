import { all, get, getMeta, run, setMeta, transaction } from './db.mjs'
import { ApiError } from './http.mjs'
import { redraw, rendering, renderOf, retryRender, spinOf, waitForRender } from './render.mjs'

export const PARTS = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg']
const plain = (skin, shirt, pants) => ({ head: skin, torso: shirt, leftArm: skin, rightArm: skin, leftLeg: pants, rightLeg: pants })
// The classic look: yellow skin, blue shirt, green pants.
const defaults = plain('#f5cd30', '#0d69ac', '#a4bd47')
// Players who saved an item while they had the first default colors get the new ones, once.
if (!getMeta('classicColors')) {
  run("UPDATE users SET avatar = '{}' WHERE avatar = ?", JSON.stringify(plain('#f2c79b', '#a4332f', '#2f4a6d')))
  setMeta('classicColors', '1')
}

// Accessories stack up to a limit. Everything else replaces what was worn of the same type.
const ACCESSORIES = new Set([8, 41, 42, 43, 44, 45, 46, 47]), MAX_ACCESSORIES = 10
const SINGLE = new Set([2, 11, 12, 17, 18, 27, 28, 29, 30, 31, 64, 65, 66, 67, 68, 69, 70, 71, 72])
export const wearable = type => ACCESSORIES.has(type) || SINGLE.has(type)

const colorsOf = userId => ({ ...defaults, ...JSON.parse(get('SELECT avatar FROM users WHERE id = ?', userId)?.avatar ?? '{}') })
const item = row => ({ id: row.itemId, name: row.name, assetType: row.assetType, creatorName: row.creatorName })
export const wornBy = userId => all("SELECT * FROM inventory WHERE userId = ? AND itemType = 'Asset' AND worn = 1 ORDER BY createdAt, itemId", userId).map(item)

const MAX_OUTFITS = 30
const outfitsOf = userId => all('SELECT * FROM outfits WHERE userId = ? ORDER BY id DESC', userId)
  .map(outfit => ({ id: outfit.id, name: outfit.name, url: outfit.renderId ? `/avatar/${outfit.renderId}-body.png` : null }))

export async function avatarApi({ method, pathname, body, user }) {
  const [, rest] = pathname.match(/^\/api\/ronovi\/avatar(?:\/([\w/-]+))?$/) ?? []
  if (!user) throw new ApiError(401, 'Log in first.')
  if (method === 'POST') {
    if (!rest) return save(user, body)
    if (rest === 'redraw') {
      if (pictureState(user.id).waiting) retryRender(user.id)
      else if (rendering) redraw(user.id)
      return { picture: pictureState(user.id) }
    }
    if (rest === 'outfits') return addOutfit(user, body)
    const outfit = rest.match(/^outfits\/(\d{1,15})\/(wear|delete)$/)
    const saved = outfit && get('SELECT * FROM outfits WHERE id = ? AND userId = ?', Number(outfit[1]), user.id)
    if (!saved) throw new ApiError(404, 'Not found.')
    if (outfit[2] === 'delete') run('DELETE FROM outfits WHERE id = ?', saved.id)
    // Items can leave an inventory after an avatar was saved with them.
    else return save(user, { colors: JSON.parse(saved.avatar), worn: JSON.parse(saved.worn).filter(id => get("SELECT 1 FROM inventory WHERE userId = ? AND itemType = 'Asset' AND itemId = ?", user.id, id)) })
    return { outfits: outfitsOf(user.id) }
  }
  if (method !== 'GET') throw new ApiError(405, 'Method not allowed.')
  if (rest === 'picture') {
    const now = pictureState(user.id)
    if (now.waiting) await waitForRender(user.id, now.id)
    return { picture: pictureState(user.id) }
  }
  const spin = rest?.match(/^(\d{1,15})\/spin$/)
  if (spin) return spinOf(Number(spin[1]))
  if (rest && !/^\d{1,15}$/.test(rest)) throw new ApiError(404, 'Not found.')
  const id = Number(rest ?? user.id)
  if (!get('SELECT 1 FROM users WHERE id = ?', id)) throw new ApiError(404, 'Player not found.')
  const shown = { colors: colorsOf(id), worn: wornBy(id), picture: pictureState(id) }
  if (rest) return shown
  const owned = all("SELECT * FROM inventory WHERE userId = ? AND itemType = 'Asset' ORDER BY createdAt DESC, itemId LIMIT 500", id).filter(row => wearable(row.assetType))
  return { ...shown, owned: owned.map(item), outfits: outfitsOf(id) }
}

function addOutfit(user, body) {
  const name = String(body.name ?? '').trim()
  if (!name || name.length > 30) throw new ApiError(400, 'Give it a name of up to 30 characters.')
  if (get('SELECT COUNT(*) AS n FROM outfits WHERE userId = ?', user.id).n >= MAX_OUTFITS) throw new ApiError(400, `You can save up to ${MAX_OUTFITS} avatars.`)
  run('INSERT INTO outfits (userId, name, avatar, worn, renderId, createdAt) VALUES (?, ?, ?, ?, ?, ?)', user.id, name, JSON.stringify(colorsOf(user.id)), JSON.stringify(wornBy(user.id).map(({ id }) => id)), renderOf(user.id, look(user.id))?.id ?? null, Date.now())
  return { outfits: outfitsOf(user.id) }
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

// Pictures change address with the look, so browsers can keep them. Until a new look is drawn, everyone keeps seeing the last one.
const look = userId => ({ colors: colorsOf(userId), items: wornBy(userId).map(({ id, assetType }) => ({ id, type: assetType })) })
export function pictureState(userId) {
  const render = renderOf(userId, look(userId)), picture = part => render?.shown ? `/avatar/${render.shown.id}-${part}.png?${render.shown.drawnAt}` : null
  return { id: render?.id ?? null, url: picture('body'), head: picture('head'), waiting: !!render && !render.ready && !render.failed, failed: !!render?.failed, missing: render?.missing ?? [] }
}

export function pictureUrl(userId, type) {
  if (userId === -1) return '/brand/mark.png' // Messages from the site itself.
  if (!get('SELECT 1 FROM users WHERE id = ?', userId)) return null
  return pictureState(userId)[/head|bust/i.test(type) ? 'head' : 'url']
}
