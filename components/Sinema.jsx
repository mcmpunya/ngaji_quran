'use client';

// Sinema (cinema) mode — ayat-by-ayat recitation over a YouTube video
// background: the playing ayat fills the screen (font auto-fits, longer ayat
// shrink) with the Malay translation beneath, like the popular "Quran with
// scenery" videos. Sound is the qari (everyayah.com); the YouTube layer stays
// muted by default so both never fight.
//
// The bottom bar keeps ONLY the playback essentials — back, surah, video,
// prev / play / next, tetapan — and AUTO-HIDES after ~3s of idle: it comes
// back on mouse movement (or any key, so a pure-remote TV can still summon
// it). Everything else (qari, terjemahan, custom YouTube link, video sound)
// lives on the standard Tetapan page (/tetapan), which a remote can actually
// walk through — popups and scrollbars cannot.
//
// Remote / D-pad: OK = play/pause, ← → = prev/next ayat, ↑/↓ = scroll a long
// ayat then the control bar, Back = back to the mushaf.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { QARI_URLS } from '../lib/qaris';
import { VIDEOS, parseYT } from '../lib/cinema';

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const toArab = (n) => String(n).split('').map((d) => AR_DIGITS[+d]).join('');
const pad3 = (n) => String(n).padStart(3, '0');

const MIN_FS_AR = 11; // smallest Arabic font — below this the (hidden) box scroll takes over
const MIN_FS_TR = 11; // smallest translation font

export default function Sinema({ quran, surahList, tafsir }) {
  const ls = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };

  const ayatCount = useCallback((s) => Number(surahList.ayat_count[String(s)]), [surahList]);
  const tafOf = useCallback((s, a) => {
    const t = tafsir[s - 1];
    for (let i = 0; i < t.length; i++) { const v = t[i][String(a)]; if (v) return v; }
    return '';
  }, [tafsir]);

  const [surah, setSurah] = useState(1);
  const [ayah, setAyah] = useState(1);
  const [chain, setChain] = useState(null);      // {surah, ayah} while reciting
  const [paused, setPaused] = useState(false);   // audio suspended (chain kept)
  const [qari, setQari] = useState('3');         // set on /tetapan — read-only here
  const [videoId, setVideoId] = useState(VIDEOS[0][0]);
  const [terjemah, setTerjemah] = useState(true); // toggled on /tetapan
  const [ytSound, setYtSound] = useState(false);  // toggled on /tetapan
  const [barOn, setBarOn] = useState(true);       // control bar visibility (idle-hides)
  const [toast, setToast] = useState('');

  const ayBoxRef = useRef(null);   // fixed-height Arabic box (the fit target)
  const ayRef = useRef(null);
  const trBoxRef = useRef(null);   // fixed-height translation box
  const trRef = useRef(null);
  const ytHostRef = useRef(null);  // becomes the YouTube iframe
  const ytRef = useRef(null);     // YT.Player handle
  const audioElRef = useRef(null); // ONE persistent <audio> (TV autoplay policy — see playFrom)
  const toastTimer = useRef(null);
  const chainRef = useRef(null);  // mirror of chain for key handlers/closures
  const videoIdRef = useRef(VIDEOS[0][0]);
  const barTimer = useRef(null);  // idle timer for the auto-hiding control bar
  const barOnRef = useRef(true);  // mirror of barOn for the key handler
  const ytSoundRef = useRef(false); // mirror of ytSound for closures/watchdog
  const wdTime = useRef(0);       // watchdog: last sampled video clock
  const wdStuck = useRef(0);      // watchdog: frozen-clock samples in a row
  const wdReloads = useRef(0);    // watchdog: stream reloads already tried
  const ytErrs = useRef(0);       // consecutive loadVideoById errors

  const showToast = useCallback((m) => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  }, []);

  const BASMALAH = quran[0][0].text;

  // ayah 1 of non-1/9 surahs carries the basmalah prefix in the source text —
  // strip it so the big-screen ayat shows its own words only
  const ayatText = useMemo(() => {
    const item = quran[surah - 1][ayah - 1];
    if (!item) return '';
    let t = item.text;
    if (ayah === 1 && surah !== 1 && surah !== 9 && t.indexOf(BASMALAH) === 0) t = t.slice(BASMALAH.length).trim();
    return t;
  }, [quran, surah, ayah, BASMALAH]);
  const terjemahText = useMemo(() => tafOf(surah, ayah), [tafOf, surah, ayah]);

  // ---------- init ----------
  useEffect(() => {
    const h = (location.hash || '').replace('#', '');
    const p = h.split('_').map(Number);
    const s0 = p.length === 2 && p[0] >= 1 && p[0] <= 114 ? p[0] : 1;
    const a0 = p.length === 2 && p[1] >= 1 && p[1] <= ayatCount(s0) ? p[1] : 1;
    setSurah(s0); setAyah(a0);
    setQari(ls('qari', '3'));
    setTerjemah(ls('enableTerjemah', '1') === '1');
    setYtSound(ls('cinemaYtSound', '0') === '1');
    const v = parseYT(ls('cinemaVideo', ''));
    if (v) setVideoId(v);
  }, [ayatCount]);

  // stay deep-linkable: /sinema#3_49 — and follow hash edits while already
  // on the page (fragment navigation does not remount the component).
  // SKIP the first run: writing the default-state hash on mount clobbered the
  // deep link (#2_282 → #1_1) before the init effect's state landed, and under
  // React StrictMode's second mount the init effect re-read the clobbered URL
  // and the page opened at 1:1 instead of the linked ayat
  const firstHashRun = useRef(true);
  useEffect(() => {
    if (firstHashRun.current) { firstHashRun.current = false; return; }
    history.replaceState(null, '', `#${surah}_${ayah}`);
  }, [surah, ayah]);
  useEffect(() => {
    const onHash = () => {
      if (chainRef.current) return; // recitation drives the display, not the URL
      const h = (location.hash || '').replace('#', '');
      const p = h.split('_').map(Number);
      if (p.length === 2 && p[0] >= 1 && p[0] <= 114 && p[1] >= 1 && p[1] <= ayatCount(p[0])) {
        setSurah(p[0]); setAyah(p[1]);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [ayatCount]);

  // ---------- auto-fit: longest ayat, smallest font ----------
  // binary-search the LARGEST font that keeps the text inside its fixed box,
  // so short ayat render big and 2:282 gracefully shrinks to fit the window
  const fitAll = useCallback(() => {
    const fitText = (el, box, hiPx, loPx) => {
      if (!el || !box) return;
      const over = (fs) => {
        el.style.fontSize = `${fs}px`;
        // scrollHeight/scrollWidth (integer, rounded UP by the browser) is the
        // same arithmetic the box's own overflow uses — getBoundingClientRect
        // is fractional and could "fit" a size the box then scrolls by ~6px
        return el.scrollHeight > box.clientHeight + 1 || el.scrollWidth > box.clientWidth + 1;
      };
      if (!over(hiPx)) return; // fits at max size — done
      let a = loPx; let b = hiPx;
      while (b - a > 1) { const m = Math.floor((a + b) / 2); if (!over(m)) a = m; else b = m; }
      // post-guard: shrink until the SETTLED layout truly fits — guards against
      // rounding drift between the search's probes and the final layout (an
      // ayat was observed passing the probe at 29px yet scrolling 6px after)
      let guard = 0;
      while (a > loPx && over(a) && guard++ < 60) a -= 1;
      el.style.fontSize = `${a}px`;
    };
    const vw = window.innerWidth || 1280; const vh = window.innerHeight || 720;
    fitText(ayRef.current, ayBoxRef.current, Math.round(Math.min(vw * 0.105, vh * 0.155, 170)), MIN_FS_AR);
    fitText(trRef.current, trBoxRef.current, Math.round(vh * 0.033), MIN_FS_TR);
  }, []);

  useLayoutEffect(() => { fitAll(); }, [ayatText, terjemahText, terjemah, fitAll]);
  useEffect(() => {
    let dead = false;
    const later = () => { if (!dead) fitAll(); };
    // Amiri Quran swaps in late on first visit — re-fit once fonts truly ready.
    // fonts.ready can resolve BEFORE the woff2 swap lands (font-display: swap),
    // so also listen for loadingdone: the late swap changes the paragraph's
    // metrics after the fit already ran and nothing else would re-trigger
    if (document.fonts?.ready) document.fonts.ready.then(later);
    document.fonts?.addEventListener?.('loadingdone', later);
    const t = setTimeout(later, 500);
    const onR = () => { setTimeout(later, 120); };
    window.addEventListener('resize', onR);
    return () => { dead = true; clearTimeout(t); window.removeEventListener('resize', onR); document.fonts?.removeEventListener?.('loadingdone', later); };
  }, [fitAll]);

  // the stage's height changes with the control bar (it wraps on narrow
  // screens) and TV-mode control sizing — refit whenever the box moves; and
  // observe the PARAGRAPHS too: a late font swap changes their metrics without
  // touching the fixed-size boxes, and that change needs a refit
  useEffect(() => {
    const targets = [ayBoxRef.current, trBoxRef.current, ayRef.current, trRef.current].filter(Boolean);
    if (!targets.length || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => fitAll());
    targets.forEach((t) => ro.observe(t));
    return () => ro.disconnect();
  }, [fitAll]);

  // ---------- YouTube background ----------
  // The user's symptom: the background "played a few seconds then failed to
  // load". Root cause: the player was fire-and-forget — ONE playVideo() on
  // ready and nothing ever looked at it again. On a TV WebView that single
  // shot is not enough: autoplay can be refused (state -1), Android's audio
  // focus pauses the iframe when the qari <audio> starts (2), a slow link
  // stalls it mid-stream (3, or "playing" with a frozen clock), and ended
  // (0) sometimes ignores the playlist loop. Fix: a WATCHDOG below samples
  // the player every few seconds and heals whichever state it fell into, so
  // the background keeps looping for as long as the recitation runs.
  useEffect(() => {
    const makePlayer = () => {
      if (!window.YT?.Player || !ytHostRef.current) return;
      const v = videoIdRef.current;
      try { ytRef.current?.destroy?.(); } catch {}
      ytRef.current = new window.YT.Player(ytHostRef.current, {
        videoId: v,
        playerVars: {
          autoplay: 1, mute: 1, controls: 0, loop: 1, playlist: v,
          playsinline: 1, rel: 0, modestbranding: 1, disablekb: 1,
          iv_load_policy: 3, fs: 0,
          // no quality var: forced 1080p was the classic "few seconds then
          // stall" on a TV link — auto lets YouTube adapt to the bandwidth
        },
        events: {
          onReady: (e) => { e.target.mute(); e.target.playVideo(); },
          onStateChange: (e) => { if (e.data === 0) { e.target.seekTo(0); e.target.playVideo(); } }, // hard loop
          onError: (e) => {
            // 2 bad param · 5 html5 error · 100 removed/private · 101/150
            // embedding blocked — try the NEXT background so the recitation
            // keeps its video layer (typing a URL on a TV is impossible)
            const cur = videoIdRef.current;
            const i = VIDEOS.findIndex(([id]) => id === cur);
            const nxt = VIDEOS[(i + 1 + Math.floor(Math.random() * (VIDEOS.length - 1))) % VIDEOS.length];
            ytErrs.current += 1;
            if (ytErrs.current > VIDEOS.length) { showToast('Video latar gagal — pilih video lain di Tetapan'); return; }
            showToast(`Video tidak dapat diputar — cuba ${nxt[1]}`);
            setVideoId(nxt[0]); lsSet('cinemaVideo', nxt[0]);
          },
        },
      });
    };
    if (window.YT?.Player) makePlayer();
    else {
      window.onYouTubeIframeAPIReady = makePlayer;
      if (!document.getElementById('yt-api')) {
        const s = document.createElement('script');
        s.id = 'yt-api'; s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
        document.head.appendChild(s);
      }
    }
    // debug handle — inspect the live player from console / TV WebView remote debug:
    // window.__sinema.yt.current.getPlayerState() / getCurrentTime()
    window.__sinema = { yt: ytRef, videoId: videoIdRef };
    return () => { try { ytRef.current?.destroy?.(); } catch {} ytRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the watchdog: sample the player every 4s and heal it (see comment above)
  useEffect(() => {
    const wd = setInterval(() => {
      const p = ytRef.current;
      if (!p?.getPlayerState) return;
      let st; try { st = p.getPlayerState(); } catch { return; }
      const t = p.getCurrentTime?.() || 0;
      if (st === 1 && t !== wdTime.current) {
        // healthy and advancing — reset the stickiness and error counters
        wdStuck.current = 0; wdReloads.current = 0; ytErrs.current = 0;
      } else if (st === 0 || st === -1 || st === 2 || st === 5) {
        // ended / never started / paused (Android audio focus steals it when
        // the qari starts) / cued: (re)start, looping back to 0 when ended
        if (st === 0) p.seekTo(0);
        p.playVideo();
      } else if ((st === 1 || st === 3) && t === wdTime.current) {
        // "playing" or buffering but the clock is frozen — the stall the user
        // saw. Reload the stream; if reloads keep failing, rotate videos.
        wdStuck.current += 1;
        if (wdStuck.current >= 2) {
          if (wdReloads.current < 3) {
            wdReloads.current += 1;
            p.loadVideoById({ videoId: videoIdRef.current, startSeconds: 0 });
            if (!ytSoundRef.current) p.mute?.();
          } else {
            const cur = videoIdRef.current;
            const i = VIDEOS.findIndex(([id]) => id === cur);
            const nxt = VIDEOS[(i + 1) % VIDEOS.length];
            showToast(`Sambungan perlahan — cuba ${nxt[1]}`);
            setVideoId(nxt[0]); lsSet('cinemaVideo', nxt[0]);
            wdReloads.current = 0;
          }
          wdStuck.current = 0;
        }
      }
      wdTime.current = t;
    }, 4000);
    return () => clearInterval(wd);
  }, [showToast]);

  // background switch without recreating the iframe — quality left on auto:
  // forcing hd1080 stalled slow TV links ("few seconds then failed to load")
  useEffect(() => {
    videoIdRef.current = videoId;
    const p = ytRef.current;
    if (p?.loadVideoById) {
      p.loadVideoById({ videoId, startSeconds: 0 });
      if (!ytSound) p.mute?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  useEffect(() => {
    ytSoundRef.current = ytSound;
    const p = ytRef.current;
    if (!p) return;
    if (ytSound) { p.unMute?.(); p.setVolume?.(25); } else p.mute?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ytSound]);

  // ---------- ayat-by-ayat audio chain ----------
  // same discipline as the mushaf reader: ONE persistent <audio> element
  // reused for every ayat — TV WebViews (TV Bro, Android TV) only let the
  // element the user's gesture started keep playing, so re-creating Audio()
  // per ayat died after ayat 1 there.
  const playFrom = useCallback((s, a) => {
    if (a > ayatCount(s)) {
      chainRef.current = null; setChain(null); setPaused(false);
      showToast('Surah selesai — tekan Main untuk ulang');
      return;
    }
    setSurah(s); setAyah(a);
    chainRef.current = { surah: s, ayah: a };
    setChain({ surah: s, ayah: a }); setPaused(false);
    let audio = audioElRef.current;
    if (!audio) {
      audio = new Audio(); audio.preload = 'auto';
      audio.addEventListener('pause', () => setPaused(true));
      audio.addEventListener('play', () => setPaused(false));
      // Android's audio focus can PAUSE the YouTube iframe the moment the
      // qari starts — nudge the background back to playing on every ayat so
      // the video stays alive for as long as the recitation runs
      audio.addEventListener('play', () => {
        const p = ytRef.current;
        if (p?.getPlayerState && p.getPlayerState() !== 1) p.playVideo?.();
      });
      audioElRef.current = audio;
    }
    let retried = false;
    audio.onended = () => playFrom(s, a + 1);
    audio.onerror = () => {
      if (chainRef.current?.ayah !== a) return;
      if (retried) { showToast('Audio gagal dimuatkan — semak sambungan'); return; }
      retried = true; audio.load();
      const rp = audio.play(); if (rp?.catch) rp.catch(() => {});
    };
    audio.src = `${QARI_URLS[qari]}${pad3(s)}${pad3(a)}.mp3`;
    audio.load();
    const p = audio.play();
    if (p?.catch) p.catch(() => showToast('Audio gagal dimuatkan — semak sambungan'));
  }, [qari, ayatCount, showToast]);

  const onMain = () => { // play / pause / resume
    const a = audioElRef.current;
    if (chainRef.current && a) {
      if (a.paused) { const rp = a.play(); if (rp?.catch) rp.catch(() => {}); }
      else a.pause();
      return;
    }
    playFrom(surah, ayah);
  };

  const gotoAyah = (a2, play) => {
    const s = surah;
    const na = Math.max(1, Math.min(a2, ayatCount(s)));
    setAyah(na);
    if (play) playFrom(s, na);
    else { chainRef.current = null; setChain(null); }
  };

  const onSurah = (e) => {
    const s2 = Number(e.target.value);
    setSurah(s2); setAyah(1);
    if (chainRef.current) { // switching surah stops the recitation (reader parity)
      const a = audioElRef.current;
      if (a) { a.pause(); a.onended = null; a.onerror = null; }
      chainRef.current = null; setChain(null);
    }
  };

  // ---------- auto-hiding control bar ----------
  // the bar fades out after ~3s of idle and comes back on mouse movement
  // (the user's ask) — plus any key or pointer press, so a pure-remote TV can
  // still summon it. While a control inside the bar HOLDS focus (remote
  // navigation), it never hides under the user.
  const pokeBar = useCallback(() => {
    setBarOn(true);
    barOnRef.current = true;
    clearTimeout(barTimer.current);
    const hide = () => {
      const cbar = document.querySelector('.sinema .cbar');
      if (cbar && document.activeElement && cbar.contains(document.activeElement)) {
        barTimer.current = setTimeout(hide, 1500); // mid-navigation: hold on
        return;
      }
      barOnRef.current = false;
      setBarOn(false);
    };
    barTimer.current = setTimeout(hide, 3200);
  }, []);
  useEffect(() => {
    window.addEventListener('mousemove', pokeBar, { passive: true });
    window.addEventListener('pointerdown', pokeBar, { passive: true });
    window.addEventListener('keydown', pokeBar);
    pokeBar();
    return () => {
      window.removeEventListener('mousemove', pokeBar);
      window.removeEventListener('pointerdown', pokeBar);
      window.removeEventListener('keydown', pokeBar);
      clearTimeout(barTimer.current);
    };
  }, [pokeBar]);

  // ---------- keyboard / remote ----------
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      // ---- remote BACK / Esc: leave fullscreen first, then back to mushaf ----
      const isBack = e.key === 'Escape' || e.key === 'GoBack' || e.keyCode === 4 || e.keyCode === 461 || e.keyCode === 10009;
      if (isBack) {
        e.preventDefault();
        if (document.fullscreenElement) document.exitFullscreen?.();
        else location.assign('/');
        return;
      }
      // ---- D-pad arrows ----
      if (e.key === 'ArrowRight') { e.preventDefault(); gotoAyah(ayah + 1, !!chainRef.current); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); gotoAyah(ayah - 1, !!chainRef.current); return; }
      // ↑/↓ with nothing focused: walk a long ayat into view (the boxes'
      // scrollbars are hidden for the design — wheel/keys still scroll them),
      // then hand focus to the control bar (TV)
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const focused = document.activeElement && document.activeElement !== document.body;
        if (!focused && tag !== 'select') {
          e.preventDefault();
          const dir = e.key === 'ArrowDown' ? 1 : -1;
          const box = [ayBoxRef.current, trBoxRef.current].find(
            (b) => b && b.scrollHeight > b.clientHeight + 2
              && (dir > 0 ? b.scrollTop + b.clientHeight < b.scrollHeight - 2 : b.scrollTop > 2),
          );
          if (box) box.scrollTop += dir * Math.round(box.clientHeight * 0.8);
          else if (!barOnRef.current) {
            // bar was idle-hidden: reveal it first, then focus once visible
            pokeBar();
            setTimeout(() => document.querySelector('.cbar select, .cbar .cbtn')?.focus(), 80);
          } else document.querySelector('.cbar select, .cbar .cbtn')?.focus();
        }
        return;
      }
      // ---- OK / Enter / Space: play/pause (Enter on a control clicks it natively) ----
      if (e.key === ' ' || e.keyCode === 32) { e.preventDefault(); onMain(); return; }
      if (e.key === 'Enter' || e.keyCode === 23) {
        const focused = document.activeElement && document.activeElement !== document.body;
        if (!focused) { e.preventDefault(); onMain(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const prog = ayatCount(surah) ? (ayah / ayatCount(surah)) * 100 : 0;

  return (
    <div className="sinema">
      {/* YouTube layer, scaled to COVER the viewport like a panorama */}
      <div className="ytbg" aria-hidden="true"><div ref={ytHostRef} /></div>
      <div className="veil" aria-hidden="true" />

      <header className="sin-head">
        <div className="sin-name">{surahList.Arabic_Language[String(surah)]}</div>
        <div className="sin-sub">{surahList.English_Translation[String(surah)] || ''} · ayat {toArab(ayah)} / {toArab(ayatCount(surah))}</div>
      </header>

      <main className="stage">
        <div className="ayat-box" ref={ayBoxRef}>
          <p className="ayat" ref={ayRef} key={`${surah}_${ayah}`} dir="rtl">{ayatText}</p>
        </div>
        {terjemah && (
          <div className="terj-box" ref={trBoxRef} dir="ltr">
            <p className="terj" ref={trRef} key={`t${surah}_${ayah}`}>{terjemahText}</p>
          </div>
        )}
      </main>

      {/* the playback essentials only — surah, video, prev/play/next, tetapan.
          Everything else lives on /tetapan. Auto-hides when idle (see pokeBar) */}
      <footer className={`cbar${barOn ? '' : ' off'}`}>
        <div className="prog" aria-hidden="true"><i style={{ width: `${prog}%` }} /></div>
        <div className="cbar-row">
          <a className="cbtn" href="/" title="Kembali ke mushaf (Back / Esc)" aria-label="Kembali ke mushaf">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l9-8 9 8M6 10v10h12V10" /></svg>
          </a>
          <select aria-label="Pilih surah" value={String(surah)} onChange={onSurah} title="Surah">
            {Array.from({ length: 114 }, (_, i) => i + 1).map((k) => (
              <option key={k} value={k}>{k}. {surahList.Arabic_Language[String(k)]}</option>
            ))}
          </select>
          <button type="button" className="cbtn" onClick={() => gotoAyah(ayah - 1, !!chainRef.current)} title="Ayat sebelum (←)" aria-label="Ayat sebelum" disabled={ayah <= 1}>
            <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M6 5h2v14H6zM20 5v14L9 12z" /></svg>
          </button>
          <button type="button" className="cbtn main" onClick={onMain} title="Main / Jeda (OK)" aria-label="Main atau jeda bacaan">
            {chain && !paused
              ? <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="6" y="6" width="12" height="12" rx="1" /></svg>
              : <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M8 5v14l11-7z" /></svg>}
          </button>
          <button type="button" className="cbtn" onClick={() => gotoAyah(ayah + 1, !!chainRef.current)} title="Ayat berikut (→)" aria-label="Ayat berikut">
            <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M16 5h2v14h-2zM4 5v14l11-7z" /></svg>
          </button>
          <select aria-label="Video latar" value={videoId} onChange={(e) => { setVideoId(e.target.value); lsSet('cinemaVideo', e.target.value); }} title="Video latar">
            {VIDEOS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <a className="cbtn set" href="/tetapan" title="Tetapan — qari, terjemahan, bunyi video" aria-label="Tetapan">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" />
            </svg>
          </a>
        </div>
        <div className="sin-hint">OK: main-jeda · ← →: ayat · ↑: kawalan · gerak tetikus: kawalan · Back: mushaf</div>
      </footer>

      {toast && <div className="sin-toast" role="status">{toast}</div>}
    </div>
  );
}
