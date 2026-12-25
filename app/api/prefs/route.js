import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../../lib/auth';
import { getFontSize, setFontSize } from '../../../lib/store';

/** GET — the account's last font size (null when the account never set one). */
export async function GET() {
  const session = await getServerSession(authOptions);
  const key = session?.user?.bookmarkKey;
  if (!key) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'database not configured' }, { status: 503 });
  }
  try {
    return NextResponse.json({ fontSize: await getFontSize(key) });
  } catch (e) {
    return NextResponse.json({ error: 'database error', detail: e.message }, { status: 503 });
  }
}

/** POST { fontSize } — remember the account's font size (10–100). */
export async function POST(req) {
  const session = await getServerSession(authOptions);
  const key = session?.user?.bookmarkKey;
  if (!key) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'database not configured' }, { status: 503 });
  }

  let body;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const size = Number(body.fontSize);
  if (!Number.isInteger(size) || size < 10 || size > 100) {
    return NextResponse.json({ error: 'fontSize must be an integer 10–100' }, { status: 400 });
  }
  try {
    return NextResponse.json({ fontSize: await setFontSize(key, size) });
  } catch (e) {
    return NextResponse.json({ error: 'database error', detail: e.message }, { status: 503 });
  }
}
