import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
if (existsSync(path.join(root, 'dev/.env'))) process.loadEnvFile(path.join(root, 'dev/.env'))

// discord.mjs reads its settings on import, so .env has to load first.
const { dataDir, get, run } = await import('./sqlite.mjs')
const { handle, useFiles } = await import('./app.mjs')
const { createUser } = await import('./accounts.mjs')
const { configured } = await import('./discord.mjs')

const captures = path.join(root, 'reference/captures/2026-live')
const assetRoots = [path.join(root, 'dev/public'), path.join(root, 'website/site')]
const port = Number(process.env.PORT) || 5080
const origin = `http://localhost:${port}`

useFiles({
  capture: name => readFile(path.join(captures, name), 'utf8'),
  authSource: () => readFile(path.join(root, 'website/build-server-src/Rbx.Api/Site/AuthPage.cs'), 'utf8'),
  async asset(pathname) {
    for (const folder of assetRoots) {
      const file = path.resolve(folder, '.' + pathname)
      const body = file.startsWith(folder + path.sep) && await readFile(file).catch(() => null)
      if (body) return body
    }
    return null
  },
})

async function firstRun() {
  if (get('SELECT id FROM users LIMIT 1')) return
  const password = randomBytes(12).toString('base64url')
  const file = path.join(dataDir, 'first-login.txt')
  await createUser({ username: 'Ronovi', password, birthday: '2000-01-01', isStaff: true })
  writeFileSync(file, `Username: Ronovi\nPassword: ${password}\n`, { mode: 0o600 })
  console.log(`Created the first staff account. Its login is in ${path.relative(root, file)}`)
}

const makeStaff = process.argv.indexOf('--make-staff')
if (makeStaff > 0) {
  const name = process.argv[makeStaff + 1] ?? ''
  const { changes } = run('UPDATE users SET isStaff = 1 WHERE username = ?', name)
  console.log(changes ? `${name} is now staff.` : `No player is named "${name}".`)
  process.exit(changes ? 0 : 1)
}

await firstRun()
http.createServer((req, res) => {
  // Stops other sites reaching this server by pointing their own domain at 127.0.0.1.
  if (req.headers.host !== `localhost:${port}`) return res.writeHead(421, { 'Content-Type': 'text/plain' }).end(`Open ${origin}`)
  return handle(origin, req, res)
}).listen(port, 'localhost', () => console.log(`Ronovi: ${origin}  (all pages: ${origin}/_preview)${configured ? '' : '\nDiscord sign-in is off: copy dev/.env.example to dev/.env and add your Client ID.'}`))
