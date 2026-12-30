import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const FILTERS = ['spam', 'invites', 'words'];

export function createStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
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
  `);

  const setColumn = (guildId, column, value) =>
    db
      .prepare(
        `INSERT INTO guilds (guild_id, ${column}) VALUES (?, ?)
         ON CONFLICT (guild_id) DO UPDATE SET ${column} = excluded.${column}`,
      )
      .run(guildId, value);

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
      db.prepare('INSERT OR IGNORE INTO banned_words VALUES (?, ?)').run(guildId, word).changes > 0,
    removeWord: (guildId, word) =>
      db.prepare('DELETE FROM banned_words WHERE guild_id = ? AND word = ?').run(guildId, word).changes > 0,

    /** Enregistre l'avertissement et renvoie { id, count }. */
    addWarning(guildId, userId, moderatorId, reason) {
      const { lastInsertRowid } = db
        .prepare(
          'INSERT INTO warnings (guild_id, user_id, moderator_id, reason, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(guildId, userId, moderatorId, reason, Date.now());
      return { id: Number(lastInsertRowid), count: this.getWarnings(guildId, userId).length };
    },
    /** Du plus récent au plus ancien. */
    getWarnings: (guildId, userId) =>
      db.prepare('SELECT * FROM warnings WHERE guild_id = ? AND user_id = ? ORDER BY id DESC').all(guildId, userId),
    getWarning: (guildId, id) =>
      db.prepare('SELECT * FROM warnings WHERE guild_id = ? AND id = ?').get(guildId, id),
    removeWarning: (guildId, id) =>
      db.prepare('DELETE FROM warnings WHERE guild_id = ? AND id = ?').run(guildId, id).changes > 0,

    getLock(channelId) {
      const row = db.prepare('SELECT previous FROM locks WHERE channel_id = ?').get(channelId);
      return row ? JSON.parse(row.previous) : null;
    },
    setLock: (channelId, previous) =>
      db.prepare('INSERT OR REPLACE INTO locks VALUES (?, ?)').run(channelId, JSON.stringify(previous)),
    removeLock: (channelId) => db.prepare('DELETE FROM locks WHERE channel_id = ?').run(channelId),

    getSetting: (guildId, key) =>
      db.prepare('SELECT value FROM settings WHERE guild_id = ? AND key = ?').get(guildId, key)?.value ?? null,
    setSetting(guildId, key, value) {
      if (value === null) db.prepare('DELETE FROM settings WHERE guild_id = ? AND key = ?').run(guildId, key);
      else db.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?, ?)').run(guildId, key, value);
    },

    getSpoilers: (guildId) =>
      db.prepare('SELECT word FROM spoiler_words WHERE guild_id = ? ORDER BY word').all(guildId).map((r) => r.word),
    addSpoiler: (guildId, word) =>
      db.prepare('INSERT OR IGNORE INTO spoiler_words VALUES (?, ?)').run(guildId, word).changes > 0,
    removeSpoiler: (guildId, word) =>
      db.prepare('DELETE FROM spoiler_words WHERE guild_id = ? AND word = ?').run(guildId, word).changes > 0,

    addTicket: (channelId, guildId, userId, type) =>
      db.prepare('INSERT INTO tickets VALUES (?, ?, ?, ?)').run(channelId, guildId, userId, type),
    getTicket: (channelId) => db.prepare('SELECT * FROM tickets WHERE channel_id = ?').get(channelId),
    getUserTicket: (guildId, userId) =>
      db.prepare('SELECT * FROM tickets WHERE guild_id = ? AND user_id = ?').get(guildId, userId),
    removeTicket: (channelId) => db.prepare('DELETE FROM tickets WHERE channel_id = ?').run(channelId),

    addPoints: (guildId, userId, points) =>
      db
        .prepare(
          `INSERT INTO points VALUES (?, ?, ?)
           ON CONFLICT DO UPDATE SET points = points + excluded.points RETURNING points`,
        )
        .get(guildId, userId, points).points,
    topPoints: (guildId) =>
      db.prepare('SELECT * FROM points WHERE guild_id = ? ORDER BY points DESC LIMIT 10').all(guildId),
  };
}
