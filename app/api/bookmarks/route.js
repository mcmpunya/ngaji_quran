import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../../lib/auth';
import {
  loadBookmarks, addBookmark, removeBookmark, mergeBookmarks, clearBookmarks,
} from '../../../lib/store';

export async function GET() {
  const session = await getServerSession(authOptions);
  const key = session?.user?.bookmarkKey;
  if (!key) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  return NextResponse.json({ bookmarks: loadBookmarks(key) });
}

export async function POST(req) {
  const session = await getServerSession(authOptions);
  const key = session?.user?.bookmarkKey;
  if (!key) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });

  let body;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const { action } = body;
  const surah = Number(body.surah);
  const ayah = Number(body.ayah);

  switch (action) {
    case 'add':
      if (!Number.isInteger(surah) || !Number.isInteger(ayah)) {
        return NextResponse.json({ error: 'surah and ayah required' }, { status: 400 });
      }
      return NextResponse.json({ bookmarks: addBookmark(key, surah, ayah) });
    case 'remove':
      if (!Number.isInteger(surah) || !Number.isInteger(ayah)) {
        return NextResponse.json({ error: 'surah and ayah required' }, { status: 400 });
      }
      return NextResponse.json({ bookmarks: removeBookmark(key, surah, ayah) });
    case 'merge':
      return NextResponse.json({ ...mergeBookmarks(key, body.bookmarks), ok: true });
    case 'clear':
      return NextResponse.json({ bookmarks: clearBookmarks(key) });
    default:
      return NextResponse.json({ error: 'unknown action' }, { status: 400 });
  }
}
