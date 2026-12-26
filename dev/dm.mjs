import { discordAgent } from './http.mjs'

const token = (process.env.DISCORD_BOT_TOKEN ?? '').trim()
const api = `${process.env.DISCORD_BASE_URL ?? 'https://discord.com'}/api/v10`

export const available = token.length > 0

async function call(path, body) {
  const res = await fetch(api + path, {
    method: 'POST', headers: { ...discordAgent, Authorization: `Bot ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(`Discord returned ${res.status}`)
  return res.json()
}

export async function sendDm(discordId, content) {
  if (!available) return false
  try {
    const channel = await call('/users/@me/channels', { recipient_id: discordId })
    await call(`/channels/${channel.id}/messages`, { content, allowed_mentions: { parse: [] } })
    return true
  } catch (err) {
    console.warn('Discord message failed:', err.message)
    return false
  }
}
