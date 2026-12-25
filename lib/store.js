import { Pool } from 'pg';

/**
 * Postgres-backed bookmark + preference store (external database via DATABASE_URL).
 *
 * Schema (auto-created on first use):
 *   jnq_bookmarks (account, surah, ayah, added_at)   — one row per bookmark
 *   jnq_user_prefs (account, font_size)              — one row per account
 *
 * `account` is the NextAuth bookmarkKey (verified email when available, else a
 * provider-scoped key) — so Google and GitHub logins that resolve to the same
 * email share one collection.
 *
 * Swap-in ready: every exported function is async; if DATABASE_URL is unset the
 * pool stays null and the API routes respond 503 so guests keep the local mirror.
 */

let pool = null;
let schemaReady = null;

function getPool() {
  if (!process.env.DATABASE_URL) return null;
  if (!pool) {
    const sslMode = (process.env.DATABASE_SSL || '').toLowerCase();
    const isLocal = /^(localhost|127\.0\.0\.1|::1)(:\d+)?$/.test(
      (process.env.DATABASE_HOST || 'localhost')
    );
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      // TLS to managed providers (Supabase/Neon/RDS reject plain connections);
      // off for plain localhost. Override explicitly with DATABASE_SSL=true|false.
      ssl: sslMode === 'false' ? false
        : sslMode === 'true' ? { rejectUnauthorized: false }
        : isLocal ? false : { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30_000,
    });
    pool.on('error', (err) => console.error('pg pool error:', err.message));
  }
  return pool;
}

async function ensureSchema() {
  const p = getPool();
  if (!p) return null;
  if (!schemaReady) {
    schemaReady = p.query(`
      CREATE TABLE IF NOT EXISTS jnq_bookmarks (
        account TEXT NOT NULL,
        surah INT NOT NULL,
        ayah INT NOT NULL,
        added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (account, surah, ayah)
      );
      CREATE TABLE IF NOT EXISTS jnq_user_prefs (
        account TEXT PRIMARY KEY,
        font_size INT NOT NULL DEFAULT 15
      );
    `).catch((err) => {
      schemaReady = null; // retry on next call
      throw err;
    });
  }
  await schemaReady;   // wait for the schema, then hand back the POOL
  return p;
}

const valid = (s, a) => Number.isInteger(s) && s >= 1 && s <= 114 &&
  Number.isInteger(a) && a >= 1 && a <= 286;

// ---------- bookmarks ----------

export async function loadBookmarks(account) {
  const p = await ensureSchema();
  if (!p) return null;
  const r = await p.query(
    'SELECT surah, ayah, added_at AS "addedAt" FROM jnq_bookmarks WHERE account = $1 ORDER BY added_at',
    [account]
  );
  return r.rows;
}

export async function addBookmark(account, surah, ayah) {
  const p = await ensureSchema();
  if (!p) return null;
  await p.query(
    'INSERT INTO jnq_bookmarks (account, surah, ayah) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
    [account, surah, ayah]
  );
  return loadBookmarks(account);
}

export async function removeBookmark(account, surah, ayah) {
  const p = await ensureSchema();
  if (!p) return null;
  await p.query(
    'DELETE FROM jnq_bookmarks WHERE account = $1 AND surah = $2 AND ayah = $3',
    [account, surah, ayah]
  );
  return loadBookmarks(account);
}

export async function mergeBookmarks(account, incoming) {
  const p = await ensureSchema();
  if (!p) return null;
  const rows = (Array.isArray(incoming) ? incoming : [])
    .map((b) => ({ surah: Number(b?.surah), ayah: Number(b?.ayah) }))
    .filter((b) => valid(b.surah, b.ayah));
  let added = 0;
  for (const b of rows) {
    const r = await p.query(
      'INSERT INTO jnq_bookmarks (account, surah, ayah) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING surah, ayah',
      [account, b.surah, b.ayah]
    );
    added += r.rowCount;
  }
  const list = await loadBookmarks(account);
  return { list, added };
}

export async function clearBookmarks(account) {
  const p = await ensureSchema();
  if (!p) return null;
  await p.query('DELETE FROM jnq_bookmarks WHERE account = $1', [account]);
  return [];
}

// ---------- user prefs (font size) ----------

export async function getFontSize(account) {
  const p = await ensureSchema();
  if (!p) return null;
  const r = await p.query(
    'SELECT font_size AS "fontSize" FROM jnq_user_prefs WHERE account = $1',
    [account]
  );
  return r.rows[0]?.fontSize ?? null;
}

export async function setFontSize(account, fontSize) {
  const p = await ensureSchema();
  if (!p) return null;
  const size = Number(fontSize);
  if (!Number.isInteger(size) || size < 10 || size > 100) return null;
  await p.query(
    `INSERT INTO jnq_user_prefs (account, font_size) VALUES ($1, $2)
     ON CONFLICT (account) DO UPDATE SET font_size = EXCLUDED.font_size`,
    [account, size]
  );
  return size;
}
