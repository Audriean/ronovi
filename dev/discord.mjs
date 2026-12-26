import { createHash, randomBytes } from 'node:crypto'
import { cookies, discordAgent, sameText, seal, setCookie, unseal } from './http.mjs'

const STATE_COOKIE = 'ronovi_discord_state', PENDING_COOKIE = 'ronovi_discord_pending'
const STATE_SECONDS = 10 * 60, PENDING_SECONDS = 30 * 60

const clientId = (process.env.DISCORD_CLIENT_ID ?? '').trim()
const clientSecret = (process.env.DISCORD_CLIENT_SECRET ?? '').trim()
const base = process.env.DISCORD_BASE_URL ?? 'https://discord.com'
const token = () => randomBytes(32).toString('base64url')

export const configured = clientId.length > 0
const redirectUri = origin => origin + '/auth/discord/callback'

export function begin(res, origin, { mode, userId = null, returnTo }) {
  const attempt = { mode, userId, returnTo, state: token(), verifier: token() }
  setCookie(res, STATE_COOKIE, seal('discord-state', attempt, STATE_SECONDS), { path: '/auth/discord', maxAge: STATE_SECONDS })
  return `${base}/oauth2/authorize?` + new URLSearchParams({
    response_type: 'code', client_id: clientId, scope: 'identify', redirect_uri: redirectUri(origin), state: attempt.state,
    code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'), code_challenge_method: 'S256',
    // Always ask, so people on a shared browser can see and switch the Discord account in use.
    prompt: 'consent',
  })
}

export function finish(req, res, state) {
  const attempt = unseal('discord-state', cookies(req)[STATE_COOKIE])
  setCookie(res, STATE_COOKIE, '', { path: '/auth/discord', maxAge: 0 })
  return attempt && state && sameText(attempt.state, state) ? attempt : null
}

export async function exchange(origin, code, verifier) {
  try {
    const form = { grant_type: 'authorization_code', client_id: clientId, code, redirect_uri: redirectUri(origin), code_verifier: verifier }
    if (clientSecret) form.client_secret = clientSecret
    const tokenResponse = await fetch(`${base}/api/oauth2/token`, { method: 'POST', headers: discordAgent, body: new URLSearchParams(form), signal: AbortSignal.timeout(10000) })
    if (!tokenResponse.ok) return console.warn('Discord token exchange returned', tokenResponse.status, (await tokenResponse.text()).slice(0, 300)), null
    const { access_token } = await tokenResponse.json()
    const userResponse = await fetch(`${base}/api/v10/users/@me`, { headers: { ...discordAgent, Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(10000) })
    if (!userResponse.ok) return console.warn('Discord user lookup returned', userResponse.status), null
    const { id, username } = await userResponse.json()
    return /^\d{1,20}$/.test(id) && username ? { id, name: String(username).slice(0, 64) } : null
  } catch (err) {
    console.warn('Discord sign-in failed:', err.message)
    return null
  }
}

// Holds a verified Discord account between the callback and the sign-up form being submitted.
export const setPending = (res, account) => setCookie(res, PENDING_COOKIE, seal('discord-pending', account, PENDING_SECONDS), { maxAge: PENDING_SECONDS })
export const pending = req => unseal('discord-pending', cookies(req)[PENDING_COOKIE])
export const clearPending = res => setCookie(res, PENDING_COOKIE, '', { maxAge: 0 })
