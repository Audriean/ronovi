import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'

export const dataDir = process.env.RONOVI_DATA ? path.resolve(process.env.RONOVI_DATA) : path.join(import.meta.dirname, 'data')
mkdirSync(dataDir, { recursive: true })

const db = new DatabaseSync(path.join(dataDir, 'ronovi.db'))
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')

const statements = new Map()
function prepare(sql) {
  if (!statements.has(sql)) statements.set(sql, db.prepare(sql))
  return statements.get(sql)
}
export const exec = sql => db.exec(sql)
export const get = (sql, ...args) => prepare(sql).get(...args)
export const all = (sql, ...args) => prepare(sql).all(...args)
export const run = (sql, ...args) => prepare(sql).run(...args)

export function transaction(fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}
