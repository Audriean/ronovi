import { all, get, run, transaction } from './db.mjs'
import { pictureUrl } from './avatar.mjs'
import { ApiError } from './http.mjs'

// Items, prices and pictures come from Roblox's public catalog. What players own is stored here.
const upstream = process.env.ROBLOX_BASE_URL
const hosts = {
  catalog: upstream ?? 'https://catalog.roblox.com',
  thumbnails: upstream ?? 'https://thumbnails.roblox.com',
  economy: upstream ?? 'https://economy.roblox.com',
}
const MINUTE = 60 * 1000, HOUR = 60 * MINUTE, DAY = 24 * HOUR
const CACHE_ROWS = 1500

const waiting = new Map()
let writes = 0
// A stored copy also covers for Roblox when it is down or limiting requests.
async function roblox(service, path, { body, lifetime = 10 * MINUTE, keep = () => true } = {}) {
  const key = `${service} ${path}${body ? ' ' + JSON.stringify(body) : ''}`
  const stored = get('SELECT value, fetchedAt FROM catalogCache WHERE key = ?', key)
  if (stored && Date.now() - stored.fetchedAt < lifetime) return JSON.parse(stored.value)
  if (!waiting.has(key)) waiting.set(key, download(service, path, body).finally(() => waiting.delete(key)))
  const { status, value } = await waiting.get(key)
  if (status === 200) {
    if (keep(value)) {
      run('INSERT OR REPLACE INTO catalogCache (key, value, fetchedAt) VALUES (?, ?, ?)', key, JSON.stringify(value), Date.now())
      if (writes++ % 50 === 0) run('DELETE FROM catalogCache WHERE key IN (SELECT key FROM catalogCache ORDER BY fetchedAt DESC LIMIT -1 OFFSET ?)', CACHE_ROWS)
    }
    return value
  }
  if (status === 404 || status === 400) return null
  if (stored) return JSON.parse(stored.value)
  throw new ApiError(503, "The marketplace couldn't load. Try again in a minute.")
}

async function download(service, path, body) {
  try {
    const res = await fetch(hosts[service] + path, {
      signal: AbortSignal.timeout(10000),
      headers: { Accept: 'application/json', 'User-Agent': 'catalog-client/1.0', ...body && { 'Content-Type': 'application/json' } },
      ...body && { method: 'POST', body: JSON.stringify(body) },
    })
    if (!res.ok) console.warn('catalog', service, res.status)
    return { status: res.status, value: res.ok ? await res.json() : null }
  } catch (err) {
    console.warn('catalog', service, err.message)
    return { status: 0 }
  }
}

const kinds = { asset: 'Asset', bundle: 'Bundle' }
const restrictions = item => item.itemRestrictions ?? []

// Rovix has one price per item: what Roblox charges, or its lowest resale price once the original stock is gone.
export function priceOf(item) {
  const resale = item.lowestResalePrice || item.lowestPrice
  if (item.hasResellers && resale > 0) return resale
  if (item.isOffSale || /off ?sale|no resellers/i.test(item.priceStatus ?? '')) return null
  return Number.isSafeInteger(item.price) && item.price >= 0 ? item.price : null
}

// What the small label on an item's picture says: LIMITED, LIMITED U, or nothing.
export const limitedLabel = item => {
  const names = restrictions(item).join()
  return /limitedunique|collectible/i.test(names) ? 'LIMITED U' : /limited/i.test(names) ? 'LIMITED' : null
}
export const averagePrice = id => roblox('economy', `/v1/assets/${id}/resale-data`, { lifetime: DAY }).then(found => found?.recentAveragePrice ?? 0, () => 0)

export function grant(userId, item) {
  const now = Date.now()
  const give = (type, id, name, assetType) =>
    run('INSERT OR IGNORE INTO inventory (userId, itemType, itemId, name, assetType, creatorName, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', userId, type, id, name, assetType, item.creatorName ?? '', now)
  give(item.itemType, item.id, item.name, item.itemType === 'Bundle' ? item.bundleType ?? 1 : item.assetType)
  for (const part of item.itemType === 'Bundle' ? item.bundledItems ?? [] : []) if (part.type === 'Asset' && part.assetType) give('Asset', part.id, part.name, part.assetType)
}

// Creator ids belong to Roblox accounts, and the same number here is a different player.
function shape(item) {
  const price = priceOf(item)
  return {
    ...item, creatorTargetId: 0, expectedSellerId: 0, price, lowestPrice: price, lowestResalePrice: 0, hasResellers: false,
    priceStatus: price === null ? 'Off Sale' : price === 0 ? 'Free' : undefined,
    isOffSale: price === null, isPurchasable: price !== null, offSaleDeadline: null,
    unitsAvailableForConsumption: price === null ? 0 : 1, saleLocationType: 'ShopAndAllExperiences',
    // The page sends these to its own resale screens, which need sellers the site doesn't have.
    itemRestrictions: restrictions(item).filter(name => !/limited|collectible/i.test(name)),
    collectibleItemId: undefined, productId: item.id,
  }
}

const recent = new Map()
function remember(item) {
  recent.delete(item.itemType + item.id)
  recent.set(item.itemType + item.id, { item, at: Date.now() })
  if (recent.size > 5000) recent.delete(recent.keys().next().value)
  return item
}

export async function findItem(type, id) {
  const known = recent.get(type + id)
  if (known && Date.now() - known.at < HOUR) return known.item
  const item = await roblox('catalog', `/v1/catalog/items/${id}/details?itemType=${type}`, { lifetime: HOUR })
  return item?.id ? remember({ ...item, itemType: type }) : null
}

const searchFields = new Set(['category', 'subcategory', 'taxonomy', 'keyword', 'sorttype', 'sortaggregation', 'salestypefilter', 'minprice', 'maxprice', 'limit', 'cursor', 'creatorname', 'creatortype', 'includenotforsale', 'topics'])
async function search(query) {
  const wanted = [...query].filter(([name, value]) => searchFields.has(name.toLowerCase()) && value && value.length <= 200).map(([name, value]) => [name.toLowerCase(), value]).sort(([a], [b]) => a < b ? -1 : 1)
  const found = await roblox('catalog', '/v2/search/items/details?' + new URLSearchParams(wanted))
  for (const item of found?.data ?? []) remember(item)
  return { keyword: found?.keyword ?? null, previousPageCursor: found?.previousPageCursor ?? null, nextPageCursor: found?.nextPageCursor ?? null, data: (found?.data ?? []).map(shape) }
}

async function details(items) {
  const wanted = (Array.isArray(items) ? items : []).slice(0, 60)
    .map(item => [kinds[String(item?.itemType ?? item?.type).toLowerCase()] ?? (item?.itemType === 2 ? 'Bundle' : 'Asset'), Number(item?.id)]).filter(([, id]) => Number.isSafeInteger(id) && id > 0)
  const found = await Promise.all(wanted.map(([type, id]) => findItem(type, id).catch(() => null)))
  return found.filter(Boolean).map(shape)
}

const bundleTypes = { 1: 'BodyParts', 2: 'AvatarAnimations', 3: 'Shoes', 4: 'DynamicHead', 5: 'DynamicHeadAvatar' }
async function bundle(id) {
  const item = await findItem('Bundle', id)
  if (!item) return null
  const price = priceOf(item)
  return {
    id: item.id, name: item.name, description: item.description, bundleType: bundleTypes[item.bundleType] ?? 'BodyParts', isRecolorable: true, items: item.bundledItems ?? [],
    creator: { id: 0, name: item.creatorName, type: item.creatorType, hasVerifiedBadge: !!item.creatorHasVerifiedBadge },
    product: { id: item.id, type: 'productType', isPublicDomain: price === 0, isForSale: price !== null, priceInRobux: price, isFree: price === 0, noPriceText: null },
    itemRestrictions: [], collectibleItemDetail: null,
  }
}

async function similar(type, id, count) {
  const item = await findItem(type, id)
  const taxonomy = item?.taxonomy?.at(-1)?.taxonomyId
  if (!taxonomy) return { data: [] }
  const found = await search(new URLSearchParams({ taxonomy, limit: 30 }))
  return { data: found.data.filter(other => other.itemType === type && other.id !== id).slice(0, Math.min(count || 7, 28)).map(other => other.id) }
}

const wholeId = text => {
  const id = Number(text)
  if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(404, 'Item not found.')
  return id
}
const owns = (userId, type, id) => !!get('SELECT 1 FROM inventory WHERE userId = ? AND itemType = ? AND itemId = ?', userId, type, id)

const refused = (reason, message, price, balance = 0) => ({
  purchased: false, purchaseResult: message, reason, errorMessage: message, title: "Couldn't buy this item", errorMsg: message, showDivId: 'TransactionFailureView',
  shortfallPrice: reason === 'InsufficientFunds' ? price - balance : 0, balanceAfterSale: balance, currentPrice: price ?? 0, expectedPrice: price ?? 0, currentCurrency: 1, statusCode: 500, pending: false,
})

async function purchase(user, id, body) {
  // An asset and a bundle can share an id, so the page's own address says which one this is.
  const type = body.itemType === 'Bundle' ? 'Bundle' : 'Asset'
  const item = await findItem(type, id)
  if (!item) throw new ApiError(404, 'Item not found.')
  const price = priceOf(item)
  if (price === null) return refused('NotForSale', "This item isn't for sale.")
  if (Number(body.expectedPrice) !== price) return refused('PriceChanged', `The price is now ${price.toLocaleString('en')} credits. Refresh and try again.`, price)
  return transaction(() => {
    const { credits } = get('SELECT credits FROM users WHERE id = ?', user.id)
    if (owns(user.id, type, id)) return refused('AlreadyOwned', 'You already own this item.', price, credits)
    if (credits < price) return refused('InsufficientFunds', `You need ${(price - credits).toLocaleString('en')} more credits.`, price, credits)
    grant(user.id, item)
    if (price) {
      run('UPDATE users SET credits = credits - ? WHERE id = ?', price, user.id)
      run("INSERT INTO transactions (userId, amount, description, createdAt, kind) VALUES (?, ?, ?, ?, 'purchase')", user.id, -price, item.name, Date.now())
    }
    return { purchased: true, purchaseResult: 'Purchase transaction success.', reason: 'Success', pending: false, errorMessage: null, productId: id, assetId: id, price, currency: 1, statusCode: 200, balanceAfterSale: credits - price }
  })
}

const owned = row => ({
  id: row.itemId, assetId: row.itemId, name: row.name, assetName: row.name, userAssetId: row.id, collectibleItemId: null, collectibleItemInstanceId: null, serialNumber: null,
  itemType: row.itemType, bundleType: bundleTypes[row.assetType], assetType: row.assetType, creator: { id: 0, name: row.creatorName, type: 'User' }, owner: null, created: new Date(row.createdAt).toISOString(), updated: new Date(row.createdAt).toISOString(), expireAt: null,
})
function inventory(table, userId, type, assetTypes, query) {
  const limit = Math.min(Math.max(Math.floor(Number(query.get('limit') ?? query.get('itemsPerPage'))) || 30, 1), 100)
  const skip = Math.min(Math.max(Math.floor(Number(query.get('cursor'))) || 0, 0), 1e6)
  const filter = assetTypes?.length ? ` AND assetType IN (${assetTypes.map(() => '?').join()})` : ''
  const rows = all(`SELECT rowid AS id, * FROM ${table} WHERE userId = ? AND itemType = ?${filter} ORDER BY createdAt ${/^asc/i.test(query.get('sortOrder')) ? 'ASC' : 'DESC'}, rowid LIMIT ? OFFSET ?`, userId, type, ...assetTypes ?? [], limit + 1, skip)
  return { previousPageCursor: skip ? String(Math.max(0, skip - limit)) : null, nextPageCursor: rows.length > limit ? String(skip + limit) : null, data: rows.slice(0, limit).map(owned) }
}
const typeList = text => (text ?? '').split(',').map(Number).filter(Number.isSafeInteger).slice(0, 40)

const favorite = /^\/_h\/catalog\/v1\/favorites\/users\/(\d+)\/(asset|bundle)s\/(\d{1,16})\/favorite$/
const own = (user, id) => { if (user.id !== Number(id)) throw new ApiError(403, "You can't change another player's favorites.") }

const routes = [
  ['GET', /^\/_h\/catalog\/v2\/search\/items\/details$/, ({ query }) => search(query)],
  ['GET', /^\/_h\/catalog\/v1\/search\/navigation-menu-items$/, () => roblox('catalog', '/v1/search/navigation-menu-items', { lifetime: DAY })],
  ['GET', /^\/_h\/catalog\/v1\/asset-to-(category|subcategory)$/, ({ match }) => roblox('catalog', `/v1/asset-to-${match[1]}`, { lifetime: DAY })],
  ['GET', /^\/_h\/catalog\/v1\/recommendations\/metadata$/, () => ({ numOfRecommendationsDisplayed: 7, numOfRecommendationsRetrieved: 7, subject: 'assets', isV2EndpointEnabled: true })],
  ['GET', /^\/_h\/catalog\/v2\/recommendations\/(asset|bundle)s$/, ({ match, query }) => similar(kinds[match[1]], wholeId(query.get(match[1] + 'Id')), Number(query.get('numItems')))],
  ['GET', /^\/_h\/catalog\/v1\/catalog\/sponsored-items$/, () => ({ data: [] })],
  ['POST', /^\/_h\/catalog\/v1\/topic\/get-topics$/, () => ({ topics: [], error: null })],
  ['GET', /^\/_h\/catalog\/v1\/catalog\/items\/(\d{1,16})\/details$/, async ({ match, query, user }) => {
    const type = kinds[query.get('itemType')?.toLowerCase()] ?? 'Asset', id = wholeId(match[1])
    const item = await findItem(type, id)
    if (!item) throw new ApiError(404, 'Item not found.')
    const mine = owns(user.id, type, id)
    return { ...shape(item), owned: mine, isPurchasable: !mine && priceOf(item) !== null }
  }],
  ['POST', /^\/_h\/(?:catalog\/v1\/catalog|apis\/marketplace-items\/v1)\/items\/details$/, async ({ body }) => ({ data: await details(body.items) })],
  ['GET', /^\/_h\/catalog\/v1\/bundles\/details$/, async ({ query }) => {
    const ids = [...query].filter(([name]) => /^bundleIds/i.test(name)).flatMap(([, value]) => value.split(',')).slice(0, 30).map(Number).filter(id => Number.isSafeInteger(id) && id > 0)
    return (await Promise.all(ids.map(bundle))).filter(Boolean)
  }],
  ['GET', /^\/_h\/catalog\/v1\/bundles\/(\d{1,16})\/details$/, async ({ match }) => await bundle(wholeId(match[1])) ?? undefined],
  ['POST', /^\/_h\/economy\/v1\/purchases\/products\/(\d{1,16})$/, ({ match, user, body, req }) =>
    purchase(user, wholeId(match[1]), { ...body, itemType: body.itemType ?? (/\/bundles\/\d/.test(req.headers.referer ?? '') ? 'Bundle' : 'Asset') })],

  ['GET', favorite, ({ match }) => {
    const row = get('SELECT * FROM favorites WHERE userId = ? AND itemType = ? AND itemId = ?', Number(match[1]), kinds[match[2]], Number(match[3]))
    return row ? { assetId: row.itemId, userId: row.userId, created: new Date(row.createdAt).toISOString() } : null
  }],
  ['POST', favorite, async ({ match, user }) => {
    own(user, match[1])
    const type = kinds[match[2]], item = await findItem(type, wholeId(match[3]))
    if (!item) throw new ApiError(404, 'Item not found.')
    run('INSERT OR IGNORE INTO favorites (userId, itemType, itemId, name, assetType, creatorName, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', user.id, type, item.id, item.name, item.assetType ?? item.bundleType ?? 1, item.creatorName ?? '', Date.now())
    return {}
  }],
  ['DELETE', favorite, ({ match, user }) => {
    own(user, match[1])
    run('DELETE FROM favorites WHERE userId = ? AND itemType = ? AND itemId = ?', user.id, kinds[match[2]], Number(match[3]))
    return {}
  }],
  ['GET', /^\/_h\/catalog\/v1\/favorites\/(asset|bundle)s\/(\d{1,16})\/count$/, async ({ match }) => (await findItem(kinds[match[1]], wholeId(match[2])))?.favoriteCount ?? 0],
  ['GET', /^\/_h\/catalog\/v1\/favorites\/users\/(\d+)\/favorites\/(\d+)\/assets$/, ({ match, query }) => inventory('favorites', Number(match[1]), 'Asset', [Number(match[2])], query)],
  ['GET', /^\/_h\/catalog\/v1\/favorites\/users\/(\d+)\/bundles$/, ({ match, query }) => inventory('favorites', Number(match[1]), 'Bundle', null, query)],

  ['GET', /^\/_h\/inventory\/v1\/users\/(\d+)\/items\/(asset|bundle|0|1|3)\/(\d{1,16})\/is-owned$/i, ({ match }) => owns(Number(match[1]), /^(bundle|3)$/i.test(match[2]) ? 'Bundle' : 'Asset', Number(match[3]))],
  ['GET', /^\/_h\/inventory\/v1\/users\/(\d+)\/items\/(asset|bundle)\/(\d{1,16})$/i, ({ match }) => {
    const row = get('SELECT rowid AS id, * FROM inventory WHERE userId = ? AND itemType = ? AND itemId = ?', Number(match[1]), kinds[match[2].toLowerCase()], Number(match[3]))
    return { previousPageCursor: null, nextPageCursor: null, data: row ? [{ type: row.itemType, id: row.itemId, name: row.name, instanceId: row.id }] : [] }
  }],
  ['GET', /^\/_h\/inventory\/v2\/users\/(\d+)\/inventory(?:\/([\d,]+))?$/, ({ match, query }) => inventory('inventory', Number(match[1]), 'Asset', typeList(match[2] ?? query.get('assetTypes')), query)],
  ['GET', /^\/_h\/catalog\/v1\/users\/(\d+)\/bundles(?:\/(\w+))?$/, ({ match, query }) => {
    const type = Object.keys(bundleTypes).find(key => key === match[2] || bundleTypes[key] === match[2])
    return inventory('inventory', Number(match[1]), 'Bundle', type ? [Number(type)] : null, query)
  }],
]

export async function catalogApi(context) {
  for (const [verb, pattern, handler] of routes) {
    const match = verb === context.method && context.pathname.match(pattern)
    if (!match) continue
    if (!context.user) throw new ApiError(401, 'Log in first.')
    return { result: await handler({ ...context, match }) }
  }
}

const pictured = { Asset: 'Asset', AssetThumbnail: 'Asset', BundleThumbnail: 'BundleThumbnail' }
const placeholder = type => `/brand/placeholder-${type === 'GameThumbnail' ? 'wide' : 'square'}.png`
const pictureSizes = [150, 420]
const localPicture = url => /^https:\/\/tr\.rbxcdn\.com\/[\w./-]+$/.test(url ?? '') ? url.replace('https://tr.rbxcdn.com', '/cdn/tr') : null

export async function thumbnails(requests) {
  const items = requests.slice(0, 100).map(item => ({ requestId: item?.requestId ?? null, type: String(item?.type), id: Number(item?.targetId) || 0, size: parseInt(item?.size) > 150 ? pictureSizes[1] : pictureSizes[0] }))
  const wanted = new Map(items.filter(item => Object.hasOwn(pictured, item.type) && Number.isSafeInteger(item.id) && item.id > 0)
    .map(item => [`${pictured[item.type]}:${item.id}:${item.size}`, { requestId: `${pictured[item.type]}:${item.id}:${item.size}`, type: pictured[item.type], targetId: item.id, size: `${item.size}x${item.size}`, format: 'Png' }]))
  const found = wanted.size ? await roblox('thumbnails', '/v1/batch', {
    body: [...wanted.values()].sort((a, b) => a.requestId < b.requestId ? -1 : 1), lifetime: DAY,
    keep: value => value.data?.every(picture => picture.state !== 'Pending'),
  }).catch(() => null) : null
  const pictures = new Map((found?.data ?? []).map(picture => [picture.requestId, picture]))
  return items.map(({ requestId, type, id, size }) => {
    const picture = pictures.get(`${pictured[type]}:${id}:${size}`), url = localPicture(picture?.imageUrl)
    const avatar = /^avatar/i.test(type), drawn = avatar && pictureUrl(id, type)
    // An avatar that was never drawn has no picture, and the pages show their own loading state for it.
    const pending = picture?.state === 'Pending' || (avatar && !drawn)
    return { requestId, errorCode: 0, errorMessage: '', targetId: id, state: pending ? 'Pending' : 'Completed', imageUrl: pending ? null : url ?? (drawn || placeholder(type)), version: 'TN3' }
  })
}
