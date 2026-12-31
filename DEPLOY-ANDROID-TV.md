# Deploying Jom Ngaji Quran to Android TV (Xiaomi & friends)

The app ships with a **TV mode** that works with the D-pad remote:

| Remote key | What it does |
| --- | --- |
| `↑` / `↓` | scroll the mushaf one line at a time; in Sinema, scroll a long ayat then the control bar |
| `←` / `→` | previous / next surah (reading mode) — or move the focus ring between toolbar buttons / modal controls; in Sinema, previous / next ayat |
| `OK` / `Enter` | activate the focused button; from a blank screen it focuses the toolbar so you can reach Tetapan, Bookmarks, Play, Sinema, etc.; in Sinema it plays/pauses the recitation |
| `Back` | close the top-most layer: word popup → waqaf popup → verse menu → Bookmarks; in Sinema, back to the mushaf |

TV mode turns itself on automatically (Android TV user-agent, or "coarse pointer with
no touchscreen" heuristics), or the first time a remote-only key arrives. It can also
be toggled manually: **Tetapan (page) → Aplikasi → "Mod TV — navigasi remote (D-pad)"**.
In TV mode controls are enlarged and every focused control gets a big cyan focus
ring, and a fresh TV opens at 28px mushaf text (couch-friendly) instead of 15px.

There are three ways to get it on the TV — pick one:

---

## Route 1 — TV browser (easiest, ~5 minutes)

Nothing to install on the TV except a browser.

1. **Host the app on a public HTTPS URL.** E.g. push the repo to GitHub and import
   it into Vercel — no env vars needed for guest usage (bookmarks stay in the TV's
   localStorage; audio streams from everyayah.com, so keep the TV online).
2. On the TV's Play Store, install **TV Bro** (an open-source browser built for the
   remote; the built-in "Google TV" browsers vary and some block keyboard input).
3. Open TV Bro → type your URL with the on-screen keyboard → the app loads.
4. Optional: in TV Bro's menu choose "Add to home screen" style pin so it's one
   click next time.

> Xiaomi caveat: international Xiaomi TVs (Google TV / Android TV) have the Play
> Store. Mainland-China Xiaomi models run MIUI TV (no Play Store) — use Route 2
> (sideload) or check whether the built-in browser can reach your URL.

## Route 2 — Package as an APK and sideload (app icon in the launcher)

This wraps the PWA in a Trusted Web Activity — it opens fullscreen like a native
app and the D-pad remote just works.

1. **Host the app** on HTTPS (Vercel/Netlify as above).
2. Go to <https://www.pwabuilder.com>, enter your URL, wait for the report, then
   **Package for stores → Android → Options**:
   - Package ID: e.g. `com.yourname.jomngaji`
   - Signing: let PWABuilder sign it, download the **APK** (the AAB is for the
     Play Store; sideloading needs the APK).
3. **Get the APK onto the TV**, any of these:
   - **Send Files to TV** app (install from Play Store on *both* phone and TV) —
     send the APK, then open it with a TV file manager (e.g. *File Commander* or
     *X-plore*).
   - **USB stick** + the TV's file manager.
   - **adb over the network**:
     ```bash
     # TV: Settings → Device Preferences → About → tap "Build"/"MI TV version" ×7
     #     → Developer options → Network debugging (ADB) ON
     adb connect <TV_IP>:5555
     adb install jom-ngaji.apk
     ```
4. Before installing, allow app installs: **Settings → Device Preferences →
   Security & Restrictions → Unknown sources** → permit the file manager you use.
5. Launch from the TV's **Apps row**. The PWA service worker caches the ~3MB of
   Quran data + font after the first load, so later launches are instant and the
   text keeps working even if the network drops (audio needs internet).

## Route 3 — Run it on your PC, open it on the TV (no cloud)

```bash
npm install
npm run build
npm start -- -H 0.0.0.0    # binds to your LAN
```

Then on the TV, in TV Bro, open `http://<your-pc-ip>:3000`. The page works fine
over plain HTTP from the LAN (PWA install/offline caching is skipped outside
HTTPS, but reading, audio and local bookmarks all work).

---

## Tips for TV use

- **Getting to Sinema / Tetapan needs no URL typing**: the mushaf toolbar has
  **Sinema** (film-strip icon) and **Tetapan** (gear icon) buttons — icon-only
  by design; hover focus announces the name, and Sinema opens at the surah
  you're reading. Sinema's bottom bar also links back to the mushaf and to Tetapan.
- **Settings are a standard page** (`/tetapan`), not a popup — the D-pad walks
  its rows like any web page, and the browser auto-scrolls the focused row
  into view. All app settings live there: account, mushaf, tema, qari, the
  cinema video background / custom YouTube link / video sound / translation
  size, TV mode, PWA.
- **The Sinema bottom bar auto-hides** after ~3s of idle (it's a design
  element, not a scrollbar). Move the mouse — or press any key on the
  remote — to summon it; while you're navigating inside it with the D-pad it
  stays visible. The bar holds the playback essentials only: back, surah,
  video selection, prev / play / next, tetapan. There is no progress line and
  no help-text row — both removed (the thin progress line above the buttons
  re-animated on every ayat and read as a flash during recitation); the header
  shows the ayat counter instead.
- **Sinema recitation opens with the basmalah** (except Al-Fatihah, whose
  ayah 1 IS the basmalah, and At-Taubah, which carries none): the qari's own
  1:1 recitation plays first as a full-screen card with its translation,
  then the chain flows into the surah's ayah 1. Each ayat ends with the same
  framed ayah-number medallion the mushaf uses (Arabic digits centred in the
  ۝ ornament). Translation size is set on Tetapan → Sinema → Saiz terjemahan
  (Kecil/Sedang/Besar; Sedang is the new, larger default) — the auto-fit still
  shrinks long translations to fit.
- **When a surah's last ayat ends, the narration auto-loads and plays the next
  surah** — basmalah prelude included (At-Taubah exempt) — with a small toast
  ("Surah selesai — sambung al-Falaq") and the header / URL hash following
  along. Pressing `→` on the last ayat while reciting rolls into the next
  surah the same way. The chain only stops when Surah 114 finishes the whole
  mushaf (a "Khatam" toast — press Main to start over), when you pause it,
  or when you pick another surah from the select.
- **Sinema header and control bar render left-to-right** (fixed an RTL bug):
  the app's root document is `dir="rtl"` (for the mushaf's Arabic flow), which
  used to leak into Sinema — the header line "The Opening · ayat ٦ / ٧"
  rendered fully reversed ("٧ / ٦ ayat · The Opening") and the control bar
  mirrored (the next-ayat button sat LEFT of play). The Sinema page now pins
  `direction: ltr`, and each Arabic-digit number in the counter sits in its
  own `<bdi>` isolate — Arabic-Indic digits are bidi-weak, so a bare
  "٦ / ٧" flips to "٧ / ٦" even in an LTR line. The Arabic ayat and surah
  name keep their right-to-left rendering.
- **The surah dropdown is a searchable picker** (both in the mushaf toolbar
  and the Sinema control bar): instead of scrolling 114 plain rows, click the
  button and TYPE — each row shows the surah in Arabic AND Malay (number,
  latin name, Malay meaning, ayat count), and the search matches all of them:
  "lembu" → Al-Baqarah, "ikhlas" → Al-Ikhlas, "the cow" (English) →
  Al-Baqarah, "فاتحة" (Arabic) → Al-Fatihah, "6" → surah 6. On the remote:
  OK opens, ↓/↑ walk the list (the current surah is highlighted and
  pre-scrolled), OK picks, Back/Esc closes — the panel owns its keys while
  open. In Sinema the panel opens UP above the bottom bar; in the reader it
  drops down from the toolbar.
- **Sign-in on a TV is painful** (typing an email with a remote). Use the app as a
  guest — bookmarks are kept locally on the TV. Sign in on your phone/laptop if
  you want the synced collection there.
- Font size: `+` / `−` via the toolbar buttons (Tetapan → Mushaf), or the keyboard
  shortcuts if you pair a keyboard. TV mode already defaults to 28px.
- Qari audio needs internet; the mushaf text itself works offline after first load.
- If the focus ring doesn't appear, toggle **Tetapan → Mod TV**. Remote keys also
  auto-enable TV mode the first time one arrives (e.g. the Back key).

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Arrows scroll but never reach buttons | Press `OK` once — focus jumps to the toolbar; arrows then move between buttons |
| Nothing happens on Back | TV Bro on some models maps Back to leaving the page — use the `×` close buttons instead |
| APK install blocked | Settings → Device Preferences → Security & Restrictions → Unknown sources → allow your file manager |
| Audio plays the first ayat, then stops | Fixed in the current build: playback now reuses one gesture-unlocked `<audio>` element (TV WebViews — TV Bro, Android TV — only let the element the user started keep playing; desktop Chrome unlocks the whole site, which is why it worked there). Pull the latest code and redeploy, then reload the page in TV Bro |
| Sinema: harakat (baris) show red and are hard to read over the video | The `Amiri Quran` webfont is the "Colored" build — its red vowel marks are baked into the font's colour layers and no CSS colour can override them. Sinema now loads the plain build (`amiri-quran-plain.woff2`, family `Amiri Quran Putih`) so letters AND baris render plain white, with the dark veil + a soft drop shadow for readability — no card behind the text. The mushaf reader keeps the coloured build on purpose (classic red-mark mushaf look) |
| Sinema: a scrollbar appears on long ayat | The scrollbar is hidden by design (`scrollbar-width: none` + `::-webkit-scrollbar { display: none }`); the font auto-fit also shrinks further now (down to 11px) so almost every ayat fits the window. If the very longest ayat (2:282) still runs past the box, mouse wheel or ↑/↓ on the remote scrolls it — invisibly |
| Sinema: background video plays a few seconds then freezes / "fails to load" | Fixed in the current build. The old player was fire-and-forget — one `playVideo()` call and nothing watched it afterwards, so any hiccup on a TV WebView killed it silently. The page now runs a watchdog that samples the player every 4 s and self-heals: autoplay refused / paused (Android audio focus steals the iframe when the qari `<audio>` starts) / ended → (re)started; "playing" but the clock frozen → stream reloaded, and after 3 failed reloads or a load error the background auto-rotates to the next video (with a toast). Quality is no longer forced to 1080p — forced-hd1080 was the classic cause of "few seconds then stall" on a TV link, so YouTube now adapts to the available bandwidth. The video keeps looping for as long as the recitation runs. To inspect the live player on the TV (remote debugging), run in the console: `window.__sinema.yt.current.getPlayerState()` (1 = playing, 2 = paused, 3 = buffering, 0 = ended, -1 = unstarted) and `getCurrentTime()` |
| Audio won't play at all | Check the TV's clock/NTP (TLS needs correct time) and that the TV can reach everyayah.com |
| Remote keys do nothing at all | Some TV browsers swallow key events; TV Bro and Chrome/WebView-based shells pass them through |
