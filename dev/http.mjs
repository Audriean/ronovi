import { createHmac, timingSafeEqual } from 'node:crypto'
import { secret } from './db.mjs'

// Discord's API turns away requests without this, and Cloudflare Workers send no User-Agent of their own.
export const discordAgent = { 'User-Agent': 'DiscordBot (https://discord.com, 1.0)' }

export class ApiError extends Error {
  constructor(status, message, code = 0, headers = {}) {
    super(message)
    this.headers = headers
    this.status = status
    this.code = code
  }
}

export async function readJson(req, limit = 64 * 1024) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new ApiError(415, 'Send JSON.')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new ApiError(413, 'Request is too large.')
    chunks.push(chunk)
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    if (body && typeof body === 'object') return body
  } catch {}
  throw new ApiError(400, 'Invalid request.')
}

export function cookies(req) {
  return Object.fromEntries((req.headers.cookie ?? '').split(/;\s*/).filter(Boolean).map(pair => {
    const at = pair.indexOf('=')
    return [pair.slice(0, at), pair.slice(at + 1)]
  }))
}

export function setCookie(res, name, value, { path = '/', maxAge }) {
  res.appendHeader('Set-Cookie', `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`)
}

export const mac = (purpose, text) => createHmac('sha256', secret).update(`${purpose}\n${text}`).digest('base64url')

export function sameText(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}

export const csrfFor = sessionToken => mac('csrf', sessionToken ?? 'signed-out')

export function seal(purpose, data, seconds) {
  const text = Buffer.from(JSON.stringify({ data, expires: Date.now() + seconds * 1000 })).toString('base64url')
  return `${text}.${mac(purpose, text)}`
}

export function unseal(purpose, value) {
  const [text, signature] = String(value ?? '').split('.')
  if (!text || !signature || !sameText(signature, mac(purpose, text))) return null
  const { data, expires } = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'))
  return expires > Date.now() ? data : null
}
