// The same interface as dev/sqlite.mjs, on the Durable Object's own SQLite database.
let storage
// Called again whenever Cloudflare restarts the object inside a process that already loaded the app.
export const useStorage = next => { storage = next }

export const all = (sql, ...args) => storage.sql.exec(sql, ...args.map(arg => arg instanceof Uint8Array ? arg.slice().buffer : arg)).toArray()
export const get = (sql, ...args) => all(sql, ...args)[0]
export const exec = sql => void all(sql)
export function run(sql, ...args) {
  all(sql, ...args)
  return get('SELECT changes() AS changes, last_insert_rowid() AS lastInsertRowid')
}
export const transaction = fn => storage.transactionSync(fn)
