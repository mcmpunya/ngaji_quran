import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../../lib/auth';
import {
  loadBookmarks, addBookmark, removeBookmark, mergeBookmarks, clearBookmarks,
} from '../../../lib/store';

const db = () => (process.env.DATABASE_URL ? true : false);

export async function GET() {
  const session = await getServerSession(authOptions);
  const key = session?.user?.bookmarkKey;
  if (!key) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  if (!db()) return NextResponse.json({ error: 'database not configured' }, { status: 503 });
  try {
    return NextResponse.json({ bookmarks: await loadBookmarks(key) });
  } catch (e) {
    return NextResponse.json({ error: 'database error', detail: e.message }, { status: 503 });
  }
}

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const key = session?.user?.bookmarkKey;
  if (!key) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  if (!db()) return NextResponse.json({ error: 'database not configured' }, { status: 503 });

  let body;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const { action } = body;
  const surah = Number(body.surah);
  const ayah = Number(body.ayah);

  try {
    switch (action) {
      case 'add':
        if (!Number.isInteger(surah) || !Number.isInteger(ayah)) {
          return NextResponse.json({ error: 'surah and ayah required' }, { status: 400 });
        }
        return NextResponse.json({ bookmarks: await addBookmark(key, surah, ayah) });
      case 'remove':
        if (!Number.isInteger(surah) || !Number.isInteger(ayah)) {
          return NextResponse.json({ error: 'surah and ayah required' }, { status: 400 });
        }
        return NextResponse.json({ bookmarks: await removeBookmark(key, surah, ayah) });
      case 'merge':
        return NextResponse.json({ ...(await mergeBookmarks(key, body.bookmarks)), ok: true });
      case 'clear':
        return NextResponse.json({ bookmarks: await clearBookmarks(key) });
      default:
        return NextResponse.json({ error: 'unknown action' }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ error: 'database error', detail: e.message }, { status: 503 });
  }
}
