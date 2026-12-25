import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import path from 'path';

/**
 * Server-side bookmark store: one JSON file per account, keyed by the verified
 * email. Logging in with Google or GitHub that resolves to the same email
 * therefore shares a single bookmark collection across devices and providers.
 * Swap this module for a database later by keeping the same function shapes.
 */

const DATA_DIR = path.join(process.cwd(), 'data', 'users');

function safeName(email) {
  return encodeURIComponent(String(email).toLowerCase());
}

function fileOf(email) {
  return path.join(DATA_DIR, safeName(email) + '.json');
}

export function loadBookmarks(email) {
  try {
    const f = fileOf(email);
    if (!existsSync(f)) return [];
    const data = JSON.parse(readFileSync(f, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function saveBookmarks(email, list) {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(fileOf(email), JSON.stringify(list, null, 2), 'utf8');
}

export function addBookmark(email, surah, ayah) {
  const list = loadBookmarks(email);
  if (list.some((b) => b.surah === surah && b.ayah === ayah)) return list;
  list.push({ surah, ayah, addedAt: new Date().toISOString() });
  saveBookmarks(email, list);
  return list;
}

export function removeBookmark(email, surah, ayah) {
  const list = loadBookmarks(email).filter(
    (b) => !(b.surah === surah && b.ayah === ayah)
  );
  saveBookmarks(email, list);
  return list;
}

export function mergeBookmarks(email, incoming) {
  const list = loadBookmarks(email);
  let added = 0;
  (Array.isArray(incoming) ? incoming : []).forEach((b) => {
    if (
      b && Number.isInteger(b.surah) && Number.isInteger(b.ayah) &&
      b.surah >= 1 && b.surah <= 114 && b.ayah >= 1 &&
      !list.some((x) => x.surah === b.surah && x.ayah === b.ayah)
    ) {
      list.push({ surah: b.surah, ayah: b.ayah, addedAt: new Date().toISOString() });
      added++;
    }
  });
  saveBookmarks(email, list);
  return { list, added };
}

export function clearBookmarks(email) {
  saveBookmarks(email, []);
  return [];
}
