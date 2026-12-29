'use client';

// Sinema (cinema) mode — ayat-by-ayat recitation over a YouTube video
// background: the playing ayat fills the screen (font auto-fits, longer ayat
// shrink) with the Malay translation beneath, like the popular "Quran with
// scenery" videos. Sound is the qari (everyayah.com); the YouTube layer stays
// muted by default so both never fight.
//
// Remote / D-pad: OK = play/pause, ← → = prev/next ayat, ↑/↓ = jump to the
// control bar, Back = back to the mushaf.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { QARI_URLS, QARIS } from '../lib/qaris';

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const toArab = (n) => String(n).split('').map((d) => AR_DIGITS[+d]).join('');
const pad3 = (n) => String(n).padStart(3, '0');

// background videos — all verified embeddable (YouTube oembed 200)
const VIDEOS = [
  ['Af0lXvKfW64', 'Kaaba — malam'],
  ['bD9kyaP_PUI', 'Makkah — senja'],
  ['AKeUssuu3Is', 'Panorama alam 4K'],
  ['KLuTLF3x9sA', 'Norway 4K'],
  ['IfpBeJQWg00', 'Gunung & ngarai 4K'],
  ['K9g4tgKCB9g', 'BBC Earth — alam'],
];
const MIN_FS_AR = 11; // smallest Arabic font — below this the (hidden) box scroll takes over
const MIN_FS_TR = 11; // smallest translation font

// accept a full URL (watch/youtu.be/shorts/embed/live) or a bare 11-char ID
const parseYT = (u) => {
  const s = String(u || '').trim();
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(s) ? s : null;
};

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
  const [qari, setQari] = useState('3');
  const [videoId, setVideoId] = useState(VIDEOS[0][0]);
  const [customUrl, setCustomUrl] = useState('');
  const [terjemah, setTerjemah] = useState(true);
  const [ytSound, setYtSound] = useState(false);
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
    const v = parseYT(ls('cinemaVideo', ''));
    if (v) setVideoId(v);
  }, [ayatCount]);

  // stay deep-linkable: /sinema#3_49 — and follow hash edits while already
  // on the page (fragment navigation does not remount the component)
  useEffect(() => { history.replaceState(null, '', `#${surah}_${ayah}`); }, [surah, ayah]);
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
        const r = el.getBoundingClientRect();
        return r.height > box.clientHeight + 1 || r.width > box.clientWidth + 1;
      };
      if (!over(hiPx)) return; // fits at max size — done
      let a = loPx; let b = hiPx;
      while (b - a > 1) { const m = Math.floor((a + b) / 2); if (!over(m)) a = m; else b = m; }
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
    // Amiri Quran swaps in late on first visit — re-fit once fonts truly ready
    if (document.fonts?.ready) document.fonts.ready.then(later);
    const t = setTimeout(later, 500);
    const onR = () => { setTimeout(later, 120); };
    window.addEventListener('resize', onR);
    return () => { dead = true; clearTimeout(t); window.removeEventListener('resize', onR); };
  }, [fitAll]);

  // the stage's height changes with the control bar (it wraps on narrow
  // screens) and TV-mode control sizing — refit whenever the box moves
  useEffect(() => {
    const box = ayBoxRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => fitAll());
    ro.observe(box);
    return () => ro.disconnect();
  }, [fitAll]);

  // ---------- YouTube background ----------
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
        },
        events: {
          onReady: (e) => { e.target.mute(); e.target.playVideo(); },
          onStateChange: (e) => { if (e.data === 0) { e.target.seekTo(0); e.target.playVideo(); } }, // hard loop
          onError: () => showToast('Video latar gagal dimuatkan — cuba video lain'),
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
    return () => { try { ytRef.current?.destroy?.(); } catch {} ytRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // background switch without recreating the iframe
  useEffect(() => {
    videoIdRef.current = videoId;
    const p = ytRef.current;
    if (p?.loadVideoById) {
      p.loadVideoById({ videoId, startSeconds: 0, suggestedQuality: 'hd1080' });
      if (!ytSound) p.mute?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  useEffect(() => {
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

  const toggleFullscreen = () => {
    try {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.().catch(() => showToast('Skrin penuh tidak disokong peranti ini'));
    } catch { showToast('Skrin penuh tidak disokong peranti ini'); }
  };

  const applyCustom = () => {
    const id = parseYT(customUrl);
    if (!id) { showToast('Pautan YouTube tidak dikenali'); return; }
    setVideoId(id); lsSet('cinemaVideo', id); setCustomUrl('');
    showToast('Latar video dikemas kini');
  };

  // ---------- keyboard / remote ----------
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      // ---- remote BACK / Esc: back to the mushaf ----
      const isBack = e.key === 'Escape' || e.key === 'GoBack' || e.keyCode === 4 || e.keyCode === 461 || e.keyCode === 10009;
      if (isBack) { e.preventDefault(); location.assign('/'); return; }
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
          else document.querySelector('.cbar select, .cbar .cbtn')?.focus();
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

      <footer className="cbar">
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
          <select aria-label="Qari" value={qari} onChange={(e) => { setQari(e.target.value); lsSet('qari', e.target.value); }} title="Qari">
            {QARIS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <select aria-label="Video latar" value={videoId} onChange={(e) => { setVideoId(e.target.value); lsSet('cinemaVideo', e.target.value); }} title="Video latar">
            {VIDEOS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <input
            type="url" placeholder="Pautan YouTube lain…" value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') applyCustom(); }}
            aria-label="Pautan YouTube tersuai"
          />
          <button type="button" className="cbtn" onClick={applyCustom} title="Guna pautan ini sebagai latar">Set</button>
          <button type="button" className={`cbtn${terjemah ? ' on' : ''}`} onClick={() => { const v = !terjemah; setTerjemah(v); lsSet('enableTerjemah', v ? '1' : '0'); }} title="Terjemahan Melayu">
            Terjemahan{terjemah ? ' ✓' : ''}
          </button>
          <button type="button" className={`cbtn${ytSound ? ' on' : ''}`} onClick={() => setYtSound((v) => !v)} title="Bunyi video latar (maraikan bacaan)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" stroke="none" />
              {ytSound
                ? <path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13" />
                : <path d="M16 9l5 6M21 9l-5 6" />}
            </svg>
          </button>
          <button type="button" className="cbtn" onClick={toggleFullscreen} title="Skrin penuh" aria-label="Skrin penuh">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
          </button>
        </div>
        <div className="sin-hint">OK / Space: main-jeda · ← →: ayat · ↑: kawalan · Back: mushaf</div>
      </footer>

      {toast && <div className="sin-toast" role="status">{toast}</div>}
    </div>
  );
}
