import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { createSavedKit } from '../public/domain.js';
import { catalog, starterUpdates } from '../public/catalog.js';

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 4000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY, body TEXT NOT NULL, position INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS saved (
      owner TEXT NOT NULL, collection_id TEXT NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY (owner, collection_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS invites (
      token TEXT PRIMARY KEY, owner TEXT NOT NULL, snapshot TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pending (
      recipient TEXT PRIMARY KEY, token TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS activations (
      recipient TEXT PRIMARY KEY, token TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
  `);
  const seed = db.prepare('INSERT OR IGNORE INTO collections VALUES (?, ?, ?)');
  catalog.forEach((collection, index) => seed.run(collection.id, JSON.stringify(collection), index));
  // Match the original body so an author's version survives an update or a restart.
  const refreshStarter = db.prepare('UPDATE collections SET body = ? WHERE id = ? AND body = ?');
  for (const { before, after } of starterUpdates) {
    refreshStarter.run(JSON.stringify(after), after.id, before);
  }
  const byCollection = db.prepare('SELECT body FROM collections WHERE id = ?');
  const byUser = db.prepare('SELECT collection_id, body FROM saved WHERE owner = ?');
  const bySaved = db.prepare('SELECT body FROM saved WHERE owner = ? AND collection_id = ?');
  const all = db.prepare('SELECT body FROM collections ORDER BY position');
  const putCollection = db.prepare(`
    INSERT INTO collections (id, body, position)
    VALUES (?, ?, (SELECT COALESCE(MAX(position) + 1, 0) FROM collections))
    ON CONFLICT (id) DO UPDATE SET body = excluded.body
  `);
  const byInvite = db.prepare('SELECT owner, snapshot FROM invites WHERE token = ?');
  const putInvite = db.prepare('INSERT INTO invites VALUES (?, ?, ?)');
  const listInvites = db.prepare('SELECT token, snapshot FROM invites WHERE owner = ? ORDER BY rowid DESC');
  const removeInvite = db.prepare('DELETE FROM invites WHERE token = ? AND owner = ?');
  const clearPending = db.prepare('DELETE FROM pending WHERE token = ?');
  const remember = db.prepare(`
    INSERT OR IGNORE INTO pending
    SELECT ?, token FROM invites
    WHERE token = ? AND owner != ? AND NOT EXISTS (SELECT 1 FROM saved WHERE owner = ?)
  `);
  const activate = db.prepare(`
    INSERT OR IGNORE INTO activations (recipient, token)
    SELECT recipient, token FROM pending
    WHERE recipient = ? AND NOT EXISTS (SELECT 1 FROM saved WHERE owner = ?)
  `);
  const putSaved = db.prepare(`
    INSERT INTO saved VALUES (?, ?, ?)
    ON CONFLICT (owner, collection_id) DO UPDATE SET body = excluded.body
  `);
  const decode = row => row ? JSON.parse(row.body) : null;

  function resolve(start) {
    if (/^s_[a-zA-Z0-9_-]{24}$/.test(start)) {
      const invite = byInvite.get(start);
      return invite ? JSON.parse(invite.snapshot) : null;
    }
    if (/^c_[a-z0-9][a-z0-9-]{0,47}$/.test(start)) return decode(byCollection.get(start.slice(2)));
    return null;
  }

  return {
    collection: id => decode(byCollection.get(id)),
    collections: () => all.all().map(decode),
    saved: owner => Object.fromEntries(byUser.all(owner).map(row => [row.collection_id, decode(row)])),
    kit: (owner, id) => decode(bySaved.get(owner, id)),
    links: owner => listInvites.all(owner).map(({ token, snapshot }) => ({ token, title: JSON.parse(snapshot).title })),
    edit: collection => putCollection.run(collection.id, JSON.stringify(collection)),
    resolve,
    join(actor) {
      if (actor.start.startsWith('s_')) remember.run(actor.id, actor.start, actor.id, actor.id);
    },
    invite(owner, snapshot) {
      const token = 's_' + randomBytes(18).toString('base64url');
      putInvite.run(token, owner, JSON.stringify(snapshot));
      return token;
    },
    revoke(owner, token) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const revoked = removeInvite.run(token, owner).changes === 1;
        if (revoked) clearPending.run(token);
        db.exec('COMMIT');
        return revoked;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    save(actor, collection, selection) {
      const kit = createSavedKit(collection, selection);
      db.exec('BEGIN IMMEDIATE');
      try {
        this.join(actor);
        const activated = activate.run(actor.id, actor.id).changes === 1;
        putSaved.run(actor.id, kit.id, JSON.stringify(kit));
        db.exec('COMMIT');
        return { kit, activated };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close(),
  };
}
