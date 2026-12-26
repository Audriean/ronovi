import { randomBytes } from 'node:crypto'
import { all, exec, get, run, transaction } from '#sqlite'

export { all, get, run, transaction }

exec(`
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    displayName TEXT NOT NULL,
    passwordHash TEXT NOT NULL,
    birthday TEXT NOT NULL,
    credits INTEGER NOT NULL DEFAULT 0,
    verified INTEGER NOT NULL DEFAULT 0,
    isStaff INTEGER NOT NULL DEFAULT 0,
    discordId TEXT UNIQUE,
    discordName TEXT,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    tokenHash TEXT PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES users(id),
    expiresAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS moderations (
    id INTEGER PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES users(id),
    kind TEXT NOT NULL,
    reason TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    expiresAt INTEGER,
    liftedAt INTEGER
  );
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES users(id),
    amount INTEGER NOT NULL,
    description TEXT NOT NULL,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS friendRequests (
    fromId INTEGER NOT NULL REFERENCES users(id),
    toId INTEGER NOT NULL REFERENCES users(id),
    createdAt INTEGER NOT NULL,
    PRIMARY KEY (fromId, toId)
  );
  CREATE TABLE IF NOT EXISTS friends (
    userId INTEGER NOT NULL REFERENCES users(id),
    friendId INTEGER NOT NULL REFERENCES users(id),
    PRIMARY KEY (userId, friendId)
  );
  CREATE TABLE IF NOT EXISTS follows (
    followerId INTEGER NOT NULL REFERENCES users(id),
    followeeId INTEGER NOT NULL REFERENCES users(id),
    createdAt INTEGER NOT NULL,
    PRIMARY KEY (followerId, followeeId)
  );
  CREATE TABLE IF NOT EXISTS ownedUsernames (
    name TEXT PRIMARY KEY COLLATE NOCASE,
    userId INTEGER NOT NULL REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS trustedDevices (
    tokenHash TEXT PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES users(id),
    device TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    expiresAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS securityEvents (
    id INTEGER PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES users(id),
    event TEXT NOT NULL,
    device TEXT NOT NULL,
    address TEXT NOT NULL,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY,
    staffId INTEGER NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    targetId INTEGER NOT NULL REFERENCES users(id),
    details TEXT NOT NULL,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES users(id),
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    isRead INTEGER NOT NULL DEFAULT 0,
    isArchived INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS messagesByUser ON messages (userId, isArchived);
  CREATE TABLE IF NOT EXISTS renders (
    id TEXT PRIMARY KEY,
    job TEXT NOT NULL,
    head TEXT,
    body TEXT,
    missing TEXT NOT NULL DEFAULT '[]',
    tries INTEGER NOT NULL DEFAULT 0,
    claimedAt INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS renderFrames (renderId TEXT NOT NULL, n INTEGER NOT NULL, picture TEXT NOT NULL, PRIMARY KEY (renderId, n));
  CREATE TABLE IF NOT EXISTS outfits (
    id INTEGER PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    avatar TEXT NOT NULL,
    worn TEXT NOT NULL,
    renderId TEXT,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS media (
    id TEXT PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES users(id),
    purpose TEXT NOT NULL,
    type TEXT NOT NULL,
    size INTEGER NOT NULL,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS mediaChunks (mediaId TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (mediaId, n));
  CREATE TABLE IF NOT EXISTS communities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT '',
    ownerId INTEGER REFERENCES users(id),
    iconId TEXT,
    verified INTEGER NOT NULL DEFAULT 0,
    shout TEXT NOT NULL DEFAULT '',
    shoutAt INTEGER,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS communityMembers (
    communityId INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    userId INTEGER NOT NULL REFERENCES users(id),
    joinedAt INTEGER NOT NULL,
    PRIMARY KEY (communityId, userId)
  );
  CREATE INDEX IF NOT EXISTS communitiesByUser ON communityMembers (userId);
  CREATE TABLE IF NOT EXISTS communityPosts (
    id INTEGER PRIMARY KEY,
    communityId INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    userId INTEGER NOT NULL REFERENCES users(id),
    text TEXT NOT NULL,
    createdAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS postsByCommunity ON communityPosts (communityId, id);
  CREATE TABLE IF NOT EXISTS catalogCache (key TEXT PRIMARY KEY, value TEXT NOT NULL, fetchedAt INTEGER NOT NULL);
  ${['inventory', 'favorites'].map(name => `CREATE TABLE IF NOT EXISTS ${name} (
    userId INTEGER NOT NULL REFERENCES users(id),
    itemType TEXT NOT NULL,
    itemId INTEGER NOT NULL,
    name TEXT NOT NULL,
    assetType INTEGER NOT NULL,
    creatorName TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    PRIMARY KEY (userId, itemType, itemId)
  );`).join('\n  ')}
  CREATE TABLE IF NOT EXISTS temporary (
    kind TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    PRIMARY KEY (kind, key)
  );
`)

const added = {
  users: {
    about: "TEXT NOT NULL DEFAULT ''", gender: 'INTEGER NOT NULL DEFAULT 1', theme: "TEXT NOT NULL DEFAULT 'default'", usernameChangedAt: 'INTEGER NOT NULL DEFAULT 0',
    showDiscord: 'INTEGER NOT NULL DEFAULT 0', acceptsRequests: 'INTEGER NOT NULL DEFAULT 1', hiddenBadges: "TEXT NOT NULL DEFAULT '[]'", nameFont: "TEXT NOT NULL DEFAULT 'Default'",
    tier: 'INTEGER NOT NULL DEFAULT 0', tierPaid: 'INTEGER NOT NULL DEFAULT 0',
    twoStep: "TEXT NOT NULL DEFAULT 'none'", totpKey: 'TEXT', totpStep: 'INTEGER NOT NULL DEFAULT 0', avatar: "TEXT NOT NULL DEFAULT '{}'", renderId: 'TEXT',
    shownId: 'TEXT', status: "TEXT NOT NULL DEFAULT ''", backgroundId: 'TEXT', prefs: "TEXT NOT NULL DEFAULT '{}'", discordAvatar: 'TEXT',
    frameId: 'TEXT', plateId: 'TEXT', effectId: 'TEXT',
  },
  renders: { spin: 'INTEGER NOT NULL DEFAULT 0', spinTries: 'INTEGER NOT NULL DEFAULT 0', redo: 'INTEGER NOT NULL DEFAULT 0', drawnAt: 'INTEGER NOT NULL DEFAULT 0' },
  inventory: { worn: 'INTEGER NOT NULL DEFAULT 0' },
  transactions: { kind: "TEXT NOT NULL DEFAULT 'adjustment'" },
  sessions: { device: "TEXT NOT NULL DEFAULT 'Unknown device'", lastSeen: 'INTEGER NOT NULL DEFAULT 0' },
}
for (const [table, columns] of Object.entries(added)) {
  const existing = all(`PRAGMA table_info(${table})`).map(column => column.name)
  for (const [name, type] of Object.entries(columns))
    if (!existing.includes(name)) exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
}

// Small site-wide values that staff can change.
export const getMeta = key => get('SELECT value FROM meta WHERE key = ?', key)?.value
export const setMeta = (key, value) => void run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value)

run('INSERT OR IGNORE INTO meta VALUES (?, ?)', 'secret', randomBytes(32).toString('hex'))
export const secret = get('SELECT value FROM meta WHERE key = ?', 'secret').value

// Short-lived records that have to outlast a restart, because Cloudflare stops an idle server within minutes.
export const temporary = (kind, lifetime) => ({
  get(key) {
    const row = get('SELECT value FROM temporary WHERE kind = ? AND key = ? AND expiresAt > ?', kind, String(key), Date.now())
    return row && JSON.parse(row.value)
  },
  set(key, value) {
    run('DELETE FROM temporary WHERE expiresAt <= ?', Date.now())
    run('INSERT OR REPLACE INTO temporary (kind, key, value, expiresAt) VALUES (?, ?, ?, ?)', kind, String(key), JSON.stringify(value), Date.now() + lifetime)
  },
  delete: key => void run('DELETE FROM temporary WHERE kind = ? AND key = ?', kind, String(key)),
})
