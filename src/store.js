import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const FILTERS = ['spam', 'invites', 'words'];

export const SCHEMA = `
  CREATE TABLE IF NOT EXISTS guilds (
    guild_id TEXT PRIMARY KEY,
    log_channel_id TEXT,
    spam INTEGER NOT NULL DEFAULT 1,
    invites INTEGER NOT NULL DEFAULT 1,
    words INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS banned_words (
    guild_id TEXT NOT NULL,
    word TEXT NOT NULL,
    PRIMARY KEY (guild_id, word)
  );
  CREATE TABLE IF NOT EXISTS warnings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS warnings_member ON warnings (guild_id, user_id);
  CREATE TABLE IF NOT EXISTS locks (
    channel_id TEXT PRIMARY KEY,
    previous TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    guild_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (guild_id, key)
  );
  CREATE TABLE IF NOT EXISTS spoiler_words (
    guild_id TEXT NOT NULL,
    word TEXT NOT NULL,
    PRIMARY KEY (guild_id, word)
  );
  CREATE TABLE IF NOT EXISTS tickets (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    UNIQUE (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS points (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    points INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
`;

export const TABLES = ['guilds', 'banned_words', 'warnings', 'locks', 'settings', 'spoiler_words', 'tickets', 'points'];

/**
 * Base SQLite locale.
 * - rows : { table: [lignes] } à charger au démarrage
 * - onWrite({ sql, args }) : appelé à chaque écriture. Les requêtes sont toutes
 *   rejouables sans effet double, pour pouvoir être renvoyées après une coupure.
 */
export function createStore(path, { rows = {}, onWrite } = {}) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  for (const table of TABLES) {
    for (const row of rows[table] ?? []) {
      const columns = Object.keys(row);
      db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(
        ...Object.values(row),
      );
    }
  }

  /** Renvoie true si une ligne a changé. */
  const write = (sql, ...args) => {
    const changed = db.prepare(sql).run(...args).changes > 0;
    if (changed) onWrite?.({ sql, args });
    return changed;
  };

  const setColumn = (guildId, column, value) =>
    write(
      `INSERT INTO guilds (guild_id, ${column}) VALUES (?, ?)
       ON CONFLICT (guild_id) DO UPDATE SET ${column} = excluded.${column}`,
      guildId,
      value,
    );

  return {
    getConfig(guildId) {
      const row = db.prepare('SELECT * FROM guilds WHERE guild_id = ?').get(guildId);
      return {
        logChannelId: row?.log_channel_id ?? null,
        filters: Object.fromEntries(FILTERS.map((f) => [f, row ? row[f] === 1 : true])),
        bannedWords: db
          .prepare('SELECT word FROM banned_words WHERE guild_id = ? ORDER BY word')
          .all(guildId)
          .map((r) => r.word),
      };
    },
    setLogChannel: (guildId, channelId) => setColumn(guildId, 'log_channel_id', channelId),
    setFilter(guildId, filter, enabled) {
      if (!FILTERS.includes(filter)) throw new Error(`Filtre inconnu : ${filter}`);
      setColumn(guildId, filter, enabled ? 1 : 0);
    },
    addWord: (guildId, word) =>
      write('INSERT OR IGNORE INTO banned_words VALUES (?, ?)', guildId, word),
    removeWord: (guildId, word) =>
      write('DELETE FROM banned_words WHERE guild_id = ? AND word = ?', guildId, word),

    /** Enregistre l'avertissement et renvoie { id, count }. */
    addWarning(guildId, userId, moderatorId, reason) {
      // Numéro suivant, sans réutiliser celui d'un avertissement retiré.
      const id = (db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'warnings'").get()?.seq ?? 0) + 1;
      write('INSERT OR REPLACE INTO warnings VALUES (?, ?, ?, ?, ?, ?)', id, guildId, userId, moderatorId, reason, Date.now());
      return { id, count: this.getWarnings(guildId, userId).length };
    },
    /** Du plus récent au plus ancien. */
    getWarnings: (guildId, userId) =>
      db.prepare('SELECT * FROM warnings WHERE guild_id = ? AND user_id = ? ORDER BY id DESC').all(guildId, userId),
    getWarning: (guildId, id) =>
      db.prepare('SELECT * FROM warnings WHERE guild_id = ? AND id = ?').get(guildId, id),
    removeWarning: (guildId, id) =>
      write('DELETE FROM warnings WHERE guild_id = ? AND id = ?', guildId, id),

    getLock(channelId) {
      const row = db.prepare('SELECT previous FROM locks WHERE channel_id = ?').get(channelId);
      return row ? JSON.parse(row.previous) : null;
    },
    setLock: (channelId, previous) =>
      write('INSERT OR REPLACE INTO locks VALUES (?, ?)', channelId, JSON.stringify(previous)),
    removeLock: (channelId) => write('DELETE FROM locks WHERE channel_id = ?', channelId),

    getSetting: (guildId, key) =>
      db.prepare('SELECT value FROM settings WHERE guild_id = ? AND key = ?').get(guildId, key)?.value ?? null,
    setSetting(guildId, key, value) {
      if (value === null) write('DELETE FROM settings WHERE guild_id = ? AND key = ?', guildId, key);
      else write('INSERT OR REPLACE INTO settings VALUES (?, ?, ?)', guildId, key, value);
    },

    getSpoilers: (guildId) =>
      db.prepare('SELECT word FROM spoiler_words WHERE guild_id = ? ORDER BY word').all(guildId).map((r) => r.word),
    addSpoiler: (guildId, word) =>
      write('INSERT OR IGNORE INTO spoiler_words VALUES (?, ?)', guildId, word),
    removeSpoiler: (guildId, word) =>
      write('DELETE FROM spoiler_words WHERE guild_id = ? AND word = ?', guildId, word),

    addTicket: (channelId, guildId, userId, type) =>
      write('INSERT OR REPLACE INTO tickets VALUES (?, ?, ?, ?)', channelId, guildId, userId, type),
    getTicket: (channelId) => db.prepare('SELECT * FROM tickets WHERE channel_id = ?').get(channelId),
    getUserTicket: (guildId, userId) =>
      db.prepare('SELECT * FROM tickets WHERE guild_id = ? AND user_id = ?').get(guildId, userId),
    removeTicket: (channelId) => write('DELETE FROM tickets WHERE channel_id = ?', channelId),

    addPoints(guildId, userId, points) {
      const row = db.prepare('SELECT points FROM points WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
      const total = (row?.points ?? 0) + points;
      write('INSERT OR REPLACE INTO points VALUES (?, ?, ?)', guildId, userId, total);
      return total;
    },
    topPoints: (guildId) =>
      db.prepare('SELECT * FROM points WHERE guild_id = ? ORDER BY points DESC LIMIT 10').all(guildId),
  };
}
