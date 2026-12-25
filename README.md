# Jom Ngaji Quran — Next.js PWA

Mushaf-style Al-Quran reader (Amiri Quran font, continuous justified flow with ۝
end-of-ayah markers, line-snapped recitation band, Malay translation) as a
Next.js app with installable PWA support and cross-device bookmark sync via
Google / GitHub OAuth.

## Features

- **Mushaf layout** — continuous justified ayah-by-ayah flow, `۝` marker with
  the verse number drawn inside the ornament, tight one-space join between
  ayah text and marker.
- **Line-snap recitation** — `↑`/`↓` move a highlight band exactly one visual
  line at a time at any font size (`+`/`−`, 10–100px), rolling into the next
  surah at the end. Keyboard: `[` `]` ayah, `←` `→` surah.
- **Audio** — 5 qaris via everyayah.com, verse-to-verse chain playback with
  follow-along highlight.
- **Translation bar** — Malay (DBP) translation of the ayah on the current
  line, toggleable.
- **PWA** — manifest + icons + service worker: the app shell, Quran data
  (3MB JSON) and the Amiri Quran font are cached; works fully offline after
  first visit. Installable ("Add to Home Screen").
- **Cross-device bookmarks** — sign in with Google or GitHub; bookmarks are
  stored server-side per account (keyed by email, so both providers pointing
  at the same address share one collection) and synced to every device. The
  first sign-in merges whatever local bookmarks the device had. Guests keep
  localStorage-only bookmarks.

## Setup

```bash
npm install
cp .env.example .env        # then fill in OAuth keys + secret
npm run dev                 # http://localhost:3000
# production
npm run build && npm start
```

### 1. Google OAuth

1. https://console.cloud.google.com/apis/credentials → *Create credentials* → *OAuth client ID* (Web application).
2. Authorized redirect URI: `http://localhost:3000/api/auth/callback/google` (or your deployed origin).
3. Put the client id/secret in `.env` as `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.

### 2. GitHub OAuth

1. https://github.com/settings/developers → *New OAuth App*.
2. Authorization callback URL: `http://localhost:3000/api/auth/callback/github`.
3. Fill `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` in `.env`.

### 3. Secrets & URL

```bash
openssl rand -base64 32        # -> NEXTAUTH_SECRET
NEXTAUTH_URL=http://localhost:3000   # your public origin in production
```

Providers are **conditional**: only the ones whose credentials are present
appear as sign-in buttons. `AUTH_PROVIDERS=google,github` can also limit the set.

## Data & storage

- `public/data/` — tanzil.net v1.2.2 text + DBP Malay translation (JSON).
- `data/users/<account>.json` — server-side bookmark store (one file per
  account). Swap `lib/store.js` for a real database when needed; the API
  shapes (`GET /api/bookmarks`, `POST {action: add|remove|merge|clear}`) can stay.

## Deploy notes

- Works on Vercel/Netlify/any Node host; set the four env vars above.
- `NEXTAUTH_URL` must be the public origin for OAuth callbacks to work.
- Bookmarks live on the server filesystem — for serverless hosts, mount
  `data/` on persistent storage or port `lib/store.js` to your DB.

## Keyboard

| Key | Action |
| --- | --- |
| `↑` / `↓` | move recitation band one line |
| `[` / `]` | previous / next ayah |
| `←` / `→` | previous / next surah |
| `+` / `−` | font size (10–100px) |
