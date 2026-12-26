export const cdnHosts = {
  js: 'js.rbxcdn.com', css: 'css.rbxcdn.com', static: 'static.rbxcdn.com', images: 'images.rbxcdn.com',
  tr: 'tr.rbxcdn.com', 'www-assets': 'www-assets.roblox.com', 'cms-media': 'cms-media.roblox.com', foundation: 'cdn.foundation.roblox.com', discord: 'cdn.discordapp.com',
}
// Keeps pages from reaching roblox.com if a URL slips past rewrite().
export const csp = "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; form-action 'self'"


export function rewrite(text, origin) {
  for (const [key, host] of Object.entries(cdnHosts))
    text = text.replace(new RegExp(`(?:https?:)?//${host.replaceAll('.', '\\.')}`, 'gi'), `${origin}/cdn/${key}`)
  return text.replace(/(?:https?:)?\/\/(?:([a-z0-9-]+)\.)?roblox\.com(?![a-z0-9.-])/gi,
    (_, sub) => !sub || sub.toLowerCase() === 'www' ? origin : `${origin}/_h/${sub}`)
}

// The scripts build absolute links from location.hostname, which drops the port.
const withPort = text => text.replace(/(location\.protocol,"\/\/?"\)\.concat\(window\.location\.)hostname\b/g, '$1host')

// Discord moves an avatar frame unless it's asked not to. Queries aren't passed on, so frames that hold still have their own address.
export const sourceOf = (key, rest) => key === 'discord' && /^still\/(?:a_)?[0-9a-f]{32}\.png$/.test(rest) ? `https://${cdnHosts.discord}/avatar-decoration-presets/${rest.slice(6)}?size=160&passthrough=false` : `https://${cdnHosts[key]}/${rest}`

const cache = new Map()
async function download(url) {
  if (cache.has(url)) return cache.get(url)
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!res.ok) return { status: res.status, type: 'text/plain', body: '' }
  const type = res.headers.get('content-type') ?? 'application/octet-stream'
  const entry = { status: 200, type, body: /javascript|css|json/.test(type) ? await res.text() : Buffer.from(await res.arrayBuffer()) }
  cache.set(url, entry)
  return entry
}

export const localize = (text, origin) => withPort(rewrite(text, origin))

export async function cdn(origin, key, rest) {
  const entry = await download(sourceOf(key, rest))
  return typeof entry.body === 'string' ? { ...entry, body: localize(entry.body, origin) } : entry
}
