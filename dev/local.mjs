// Runs the whole site on this computer for "Start Rovix.bat", with its own accounts database.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const url = `http://localhost:${Number(process.env.PORT) || 5080}`

process.on('uncaughtException', err => {
  console.error(err.code === 'EADDRINUSE' ? `Rovix is already running, or another program is using ${url}.` : err)
  process.exit(1)
})

// The avatar program reads the same file, so the two always share a key.
const settingsFile = path.join(root, 'renderer/settings.json')
if (!existsSync(settingsFile)) writeFileSync(settingsFile, JSON.stringify({ rccFolder: '', robloxKey: '', key: randomBytes(32).toString('hex') }, null, 2))
process.env.RENDER_KEY = JSON.parse(readFileSync(settingsFile, 'utf8').replace(/^\uFEFF/, '')).key

await import('./preview.mjs')
const { dataDir } = await import('./sqlite.mjs')
const login = path.join(dataDir, 'first-login.txt')
if (existsSync(login)) console.log(`\nLog in with the staff account that was made for this computer:\n${readFileSync(login, 'utf8')}`)
console.log('Keep this window open. Close it to stop the site.')
if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' })
