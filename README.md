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
- **Sinema mode (`/sinema`)** — ayat-by-ayat recitation over a panoramic
  YouTube video background (Kaaba/scenery presets or any YouTube link), the
  playing ayat big on screen with the Malay translation beneath. Font
  auto-fits: short ayat render large, the longest ayat (2:282) shrinks to fit
  the window. Works with the TV remote: `OK` play/pause, `←`/`→` prev/next
  ayat, `↑` control bar, `Back` back to the mushaf.
- **Translation bar** — Malay (DBP) translation of the ayah on the current
  line, toggleable.
- **PWA** — manifest + icons + service worker: the app shell, Quran data
  (3MB JSON) and the Amiri Quran font are cached; works fully offline after
  first visit. Installable ("Add to Home Screen").
- **Cross-device bookmarks (Postgres)** — sign in with Google or GitHub;
  bookmarks live in an external PostgreSQL database (`DATABASE_URL`) keyed by
  account (verified email), so both providers pointing at the same address
  share one collection, synced to every device. First sign-in merges whatever
  local bookmarks the device had. Guests keep localStorage-only bookmarks.
- **Remembered font size** — the last font size (10–100px) is stored per
  account too, so a device you never touched still opens at your preferred
  size after sign-in. Guests keep it in localStorage.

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
- **External PostgreSQL** — bookmarks and font size live in your Postgres
  instance (Supabase / Neon / RDS / self-hosted). Set in `.env`:

  ```bash
  DATABASE_URL=postgres://user:pass@host:5432/dbname?sslmode=require
  DATABASE_HOST=host          # anything but localhost => TLS on (auto)
  DATABASE_SSL=              # 'true' | 'false' to force; default auto
  ```

  Tables `jnq_bookmarks` and `jnq_user_prefs` are created automatically on
  first use — no migration step. Without `DATABASE_URL` the sync API returns
  503 and the app falls back to local-only bookmarks, still fully usable.

  API shapes (in case you want other clients): `GET/POST /api/bookmarks`
  (`{action: add|remove|merge|clear, surah, ayah}`) and
  `GET/POST /api/prefs` (`{fontSize}`).

## Deploy notes

- Works on Vercel/Netlify/any Node host; set the OAuth env vars above plus
  `DATABASE_URL` for sync (pooled `pg` connections; on serverless platforms
  the pool re-attaches per lambda — keep `max` small or use a pooler like
  Supabase's port 6543 / Neon's `-pooler` host).
- `NEXTAUTH_URL` must be the public origin for OAuth callbacks to work.
- Bookmarks/prefs live in Postgres, so nothing is lost across deploys.

## Android TV (Xiaomi etc.)

The app is remote-ready: D-pad arrows scroll the mushaf / move focus between
controls, `OK` activates, `Back` closes popups and modals (see
[DEPLOY-ANDROID-TV.md](./DEPLOY-ANDROID-TV.md) for the full TV deployment guide —
browser, sideloaded APK, or LAN host). TV mode is detected automatically and can
be toggled in Tetapan → Aplikasi. The sinema page (`/sinema`, the 🎬 toolbar
button) is likewise remote-driven and makes a good TV "channel": press `OK` on
"Main" and the whole surah plays over the video background.

## Keyboard

| Key | Action |
| --- | --- |
| `↑` / `↓` | move recitation band one line |
| `[` / `]` | previous / next ayah |
| `←` / `→` | previous / next surah (or move focus between controls — TV mode) |
| `+` / `−` | font size (10–100px) |
| `Enter` | focus the toolbar (TV mode) |
| `Esc` / remote `Back` | close the top-most popup / modal |

Sinema page (`/sinema`): `OK` / `Space` play-pause · `←` / `→` prev/next
ayat · `↑` / `↓` focus the control bar · `Esc` / `Back` back to the mushaf.
