// Collects everything the deployed site serves into dist/. Wrangler runs this before each deploy.
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const from = (...parts) => path.join(root, ...parts)
const dist = from('dist')

rmSync(dist, { recursive: true, force: true })
mkdirSync(dist)
// dev/public goes last because its files win over website/site, as they do in dev/preview.mjs.
cpSync(from('website/site'), dist, { recursive: true })
cpSync(from('dev/public'), dist, { recursive: true })
// The worker refuses outside requests for /_private.
cpSync(from('reference/captures/2026-live'), path.join(dist, '_private/captures'), { recursive: true })
cpSync(from('website/build-server-src/Rbx.Api/Site/AuthPage.cs'), path.join(dist, '_private/auth-page.txt'))
