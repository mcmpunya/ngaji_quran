'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { signIn, signOut, useSession } from 'next-auth/react';

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const QARI_URLS = {
  1: 'https://everyayah.com/data/AbdulSamad_64kbps_QuranExplorer.Com/',
  2: 'https://everyayah.com/data/Abdurrahmaan_As-Sudais_192kbps/',
  3: 'https://everyayah.com/data/Alafasy_128kbps/',
  4: 'https://everyayah.com/data/warsh/warsh_yassin_al_jazaery_64kbps/',
  5: 'https://everyayah.com/data/Abdullaah_3awwaad_Al-Juhaynee_128kbps/',
};
const QARIS = [
  ['1', 'Abdul Basit Abdul Samad'],
  ['2', 'Abdurrahmaan As-Sudais'],
  ['3', 'Alafasy'],
  ['4', 'Yassin Al Jazaery - warsh'],
  ['5', 'Abdullaah Awaad Al-Juhaynee'],
];
const MAXFS = 100, MINFS = 10, STEP = 5;

const pad3 = (n) => String(n).padStart(3, '0');
const toArab = (n) => String(n).split('').map((d) => AR_DIGITS[+d]).join('');
// standalone waqaf (pause) tokens in the mushaf text: ۖ ۗ ۘ ۙ ۚ ۛ ۜ ۞ ۩
const WAQF_CHARS = 'ۖۗۘۙۚۛۜ۞۩';
const isWaqfToken = (t) => t && WAQF_CHARS.indexOf(t) >= 0 && Array.from(t).every((c) => WAQF_CHARS.indexOf(c) >= 0);
// the seven Madani mushaf stop signs + sajdah, shown when a waqaf sign is clicked
const WAQF_INFO = {
  'ۖ': { name: 'صلٰى — Waṣl Awlā', ms: 'Lebih baik diteruskan; berhenti di sini harusdipertimbangkan tetapi kurang baik.' },
  'ۗ': { name: 'قلٰى — Waqf Awlā', ms: 'Lebih baik berhenti di sini; diteruskan juga harusdipertimbangkan.' },
  'ۘ': { name: 'م — Waqf Lāzim', ms: 'Wajib berhenti. Diteruskan boleh mengubah maksud ayat.' },
  'ۙ': { name: 'لا — Lā Mamnūʿ', ms: 'Tidak harus berhenti; teruskan bacaan sehingga tempat sesuai yang lain.' },
  'ۚ': { name: 'ج — Waqf Jāʾiz', ms: 'Boleh berhenti atau diteruskan — kedua-duanya sama baik.' },
  '\u06db': { name: 'معانقة — Muʿanaqah', ms: 'Berhenti di SALAH SATU tanda ini sahaja (jangan kedua-duanya).' },
  'ۜ': { name: 'س — Saktah', ms: 'Berhenti seketika tanpa bernafas, kemudian teruskan tanpa menyambung kata.' },
  '۞': { name: 'Sajdah Tilāwah', ms: 'Tanda sujud tilawah: disyorkan sujud selepas bacaan ayat ini.' },
  '۩': { name: 'Sajdah Wājibah', ms: 'Tanda sujud tilawah (Mushaf Madani menggabungkan tanda sujud).' },
};
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTerjemah = (t) =>
  escapeHtml(t).replace(/(\[.*?\]|\(.*?\))/g, '<span class="text-secondary">$&</span>');

export default function MushafReader({ quran, surahList, tafsir, wbw }) {
  const BASMALAH = quran[0][0].text;
  const ayatCount = useCallback((s) => Number(surahList.ayat_count[String(s)]), [surahList]);
  const tafOf = useCallback((surah, ayah) => {
    const t = tafsir[surah - 1];
    for (let i = 0; i < t.length; i++) {
      const v = t[i][String(ayah)];
      if (v) return v;
    }
    return '';
  }, [tafsir]);

  // ---------- persisted settings ----------
  const ls = (k, d) => {
    try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; }
  };
  const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };

  const [fontsize, setFontsize] = useState(15);
  const [qari, setQari] = useState('3');
  const [terjemah, setTerjemah] = useState(true);
  const [nomborArab, setNomborArab] = useState(true);
  const [perbaris, setPerbaris] = useState(false); // one ayat per line (block layout)
  const [tema, setTema] = useState('cerah'); // 'cerah' | 'gelap' | 'warisan'
  const [installEvt, setInstallEvt] = useState(null); // PWA beforeinstallprompt
  const [tvMode, setTvMode] = useState(false);   // Android TV / D-pad remote mode

  // ---------- reader state ----------
  const [hash, setHash] = useState('1_1');
  const [surah, ayah] = useMemo(() => {
    const p = hash.split('_').map(Number);
    return p.length === 2 && p[0] >= 1 && p[0] <= 114 ? p : [1, 1];
  }, [hash]);

  const [goAyah, setGoAyah] = useState(null);   // {surah, ayah, scroll, after}
  const [lineIdx, setLineIdx] = useState(0);
  const [tbar, setTbar] = useState(null);       // {ref, text}
  const [playingAyah, setPlayingAyah] = useState(null); // {surah, ayah} currently recited
  const [toast, setToast] = useState('');
  const [menu, setMenu] = useState(null);      // {x, y, surah, ayah}
  const [wordPop, setWordPop] = useState(null); // {x, y, word, translit, ms, en, ref, ayahText}
  const [waqPop, setWaqPop] = useState(null);  // {x, y, sign, name, ms} waqaf-rule explainer
  const [bmOpen, setBmOpen] = useState(false);
  const [setOpen, setSetOpen] = useState(false);
  const [bookmarks, setBookmarks] = useState([]);
  const [syncFailed, setSyncFailed] = useState(false); // signed in but DB unreachable

  const flowRef = useRef(null);
  const lineMapRef = useRef([]);
  const audioRef = useRef(null);       // the audio element while reciting (null = idle)
  const audioElRef = useRef(null);     // ONE persistent <audio>, reused for every ayat — see playChain
  const playingRef = useRef(null); // mirror of playingAyah for stale closures
  const toastTimer = useRef(null);
  const { data: session } = useSession();
  const signedIn = !!session?.user;
  const syncKey = session?.user?.bookmarkKey || null;

  // ---------- init from storage ----------
  useEffect(() => {
    // TV detection: saved override > UA sniff > coarse pointer with no touchscreen
    // (phones/tablets report maxTouchPoints > 0; TV remotes don't)
    const savedTv = ls('tvMode', '');
    const tvUA = /TV\b|Android\s?TV|Leanback|CrKey|SmartTV|Web0S|Tizen|HbbTV|NetCast|BRAVIA|SHIELD|AFT/i.test(navigator.userAgent || '');
    const tvOn = savedTv === '1' ? true : savedTv === '0' ? false : (tvUA || (window.matchMedia?.('(pointer:coarse)')?.matches && !(navigator.maxTouchPoints > 0)));
    applyTv(tvOn, false);
    // couch distance: a fresh TV opens with bigger text (a saved size still wins)
    setFontsize(Number(ls('fontsize', tvOn ? 28 : 15)) || (tvOn ? 28 : 15));
    setQari(ls('qari', '3'));
    setTerjemah(ls('enableTerjemah', '1') === '1');
    setNomborArab(ls('nomborArab', '1') === '1');
    setPerbaris(ls('perbaris', '0') === '1');
    const t = ls('tema', 'cerah');
    setTema(['gelap', 'warisan'].includes(t) ? t : 'cerah');
    document.documentElement.setAttribute('data-theme', t);
    const h = (location.hash || '').replace('#', '');
    const p = h.split('_').map(Number);
    if (p.length === 2 && p[0] >= 1 && p[0] <= 114 && p[1] >= 1 && p[1] <= Number(surahList.ayat_count[String(p[0])])) {
      setHash(h);
    } else {
      history.replaceState(null, '', '#1_1');
    }
    if (tvOn && ls('tvHint', '') !== '1') {
      lsSet('tvHint', '1');
      showToast('Mod TV aktif — D-pad: navigasi · OK: pilih · Back: tutup');
    }
  }, [surahList]);

  const applyTema = (t) => {
    setTema(t);
    lsSet('tema', t);
    document.documentElement.setAttribute('data-theme', t);
  };

  // ---------- PWA: capture install prompt for the Settings button ----------
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setInstallEvt(e);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches
      || navigator.standalone === true;
    setInstalled(Boolean(standalone));
    const onInstalled = () => { setInstalled(true); setInstallEvt(null); };
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, []);

  // ---------- bookmarks: local mirror, server sync when signed in ----------
  const localBms = () => {
    try { return JSON.parse(ls('bookmarks', '[]')) || []; } catch { return []; }
  };
  const setLocalBms = (list) => {
    lsSet('bookmarks', JSON.stringify(list));
    setBookmarks(list);
  };

  // load: signed-in -> server list merged over local; guest -> local
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (syncKey) {
        try {
          const res = await fetch('/api/bookmarks');
          if (res.ok) {
            const data = await res.json();
            if (cancelled) return;
            // merge local into server (first login carries local marks up)
            const local = localBms();
            const needsPush = local.some((b) => !data.bookmarks.some((x) => x.surah === b.surah && x.ayah === b.ayah));
            if (needsPush) {
              const up = await fetch('/api/bookmarks', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ action: 'merge', bookmarks: local }),
              });
              if (!up.ok) {
                // server unreachable mid-merge: fall back to local list, no wipe
                if (!cancelled) setBookmarks(local);
                return;
              }
              const merged = await up.json();
              // merge endpoint returns { list, added } — not { bookmarks }
              const list = merged.list || merged.bookmarks || [];
              setBookmarks(list);
              setLocalBms(list);
            } else {
              setBookmarks(data.bookmarks || []);
              setLocalBms(data.bookmarks || []);
            }
            setSyncFailed(false);
            return;
          }
          // signed in but sync backend unavailable (503): local mirror only
          if (!cancelled) { setBookmarks(localBms()); setSyncFailed(true); }
          return;
        } catch {
          if (!cancelled) { setBookmarks(localBms()); setSyncFailed(true); }
          return;
        }
      }
      if (!cancelled) { setBookmarks(localBms()); setSyncFailed(false); } // guest: no sync to fail
    })();
    return () => { cancelled = true; };
  }, [syncKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- font size: server value on sign-in, debounced push on change ----------
  const pushFontRef = useRef(null);
  useEffect(() => {
    if (!syncKey) return; // guests: localStorage only
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/prefs');
        if (res.ok) {
          const data = await res.json();
          // account has a remembered size -> adopt it (cross-device memory)
          if (!cancelled && Number.isInteger(data.fontSize)) {
            setFontsize(data.fontSize);
            lsSet('fontsize', data.fontSize);
          }
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [syncKey]);

  useEffect(() => {
    if (!syncKey) return;
    // debounce: only the last size within 1.2s of stepping hits the DB
    clearTimeout(pushFontRef.current);
    pushFontRef.current = setTimeout(() => {
      fetch('/api/prefs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fontSize: fontsize }),
      }).catch(() => {});
    }, 1200);
  }, [fontsize, syncKey]);

  const persistBookmark = async (action, surah, ayah) => {
    let list;
    if (signedIn) {
      const res = await fetch('/api/bookmarks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, surah, ayah }),
      });
      if (!res.ok) {
        // keep local state authoritative; mark sync broken so the panel says so
        setSyncFailed(true);
        showToast('Penyegerakan gagal — semak sambungan');
        return localBms();
      }
      const data = await res.json();
      list = data.bookmarks || [];
      setSyncFailed(false);
    } else {
      const cur = localBms();
      list = action === 'add'
        ? cur.some((b) => b.surah === surah && b.ayah === ayah) ? cur : [...cur, { surah, ayah }]
        : action === 'clear'
          ? []
          : cur.filter((b) => !(b.surah === surah && b.ayah === ayah));
    }
    setLocalBms(list);
    return list;
  };

  const showToast = (msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 1900);
  };

  // ---------- TV remote / D-pad navigation ----------
  const applyTv = (on, persist) => {
    setTvMode(on);
    document.documentElement.setAttribute('data-tv', on ? 'on' : 'off');
    if (persist) lsSet('tvMode', on ? '1' : '0');
  };

  const visibleFocusables = (list) => list.filter((el) => {
    if (el.disabled) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });

  // spatial navigation scope: open verse menu > open modal > toolbar + popups
  const focusableEls = () => {
    const vm = document.querySelector('.vmenu');
    if (vm) return visibleFocusables([...vm.querySelectorAll('button, a')]);
    const ov = document.querySelector('.overlay.open');
    if (ov) return visibleFocusables([...ov.querySelectorAll('button, select, input, a')]);
    return visibleFocusables([
      ...document.querySelectorAll('.nav button, .nav select, .page a, .wordpop button, .waqpop button'),
    ]);
  };

  // D-pad move: nearest control in the pressed direction; aligned ones win
  const moveFocus = (dir) => {
    const els = focusableEls();
    if (!els.length) return false;
    const cur = document.activeElement && els.includes(document.activeElement) ? document.activeElement : null;
    if (!cur) {
      // nothing focused yet: start at the control nearest the viewport centre
      const vcx = window.innerWidth / 2;
      const vcy = window.innerHeight / 2;
      let first = els[0];
      let fd = Infinity;
      els.forEach((el) => {
        const r = el.getBoundingClientRect();
        const d = Math.hypot(r.left + r.width / 2 - vcx, r.top + r.height / 2 - vcy);
        if (d < fd) { fd = d; first = el; }
      });
      first.focus();
      first.scrollIntoView?.({ block: 'nearest' });
      return true;
    }
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;
    const horizontal = dir === 'left' || dir === 'right';
    const toward = dir === 'left' || dir === 'up' ? -1 : 1;
    let best = null;
    let bestScore = Infinity;
    els.forEach((el) => {
      if (el === cur) return;
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width / 2;
      const ey = r.top + r.height / 2;
      const axis = horizontal ? ex - cx : ey - cy;
      if (axis * toward <= 0) return; // not in that direction
      const perp = horizontal ? Math.abs(ey - cy) : Math.abs(ex - cx);
      const overlap = horizontal
        ? Math.min(cr.bottom, r.bottom) - Math.max(cr.top, r.top) // rows aligned
        : Math.min(cr.right, r.right) - Math.max(cr.left, r.left); // columns aligned
      const score = Math.abs(axis) + (overlap > 0 ? 0 : perp * 1.5);
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (!best) return false;
    best.focus();
    best.scrollIntoView?.({ block: 'nearest' });
    return true;
  };

  // ---------- font ----------
  useEffect(() => {
    document.documentElement.style.setProperty('--fs', fontsize + 'px');
    lsSet('fontsize', fontsize);
  }, [fontsize]);

  // ---------- translation bar visibility ----------
  useEffect(() => {
    document.body.classList.toggle('has-terj', terjemah);
  }, [terjemah]);

  // ---------- render markup ----------
  const fmtVerse1 = (text) =>
    text.indexOf(BASMALAH) === 0 ? text.slice(BASMALAH.length).trim() : text;

  const flowHTML = useMemo(() => {
    const q = quran[surah - 1];
    const num = (n) => (nomborArab ? toArab(n) : n);
    let html = '';
    q.forEach((item) => {
      const a = item.ayat;
      const isV1 = a === 1 && surah !== 1 && surah !== 9;
      const text = isV1 ? fmtVerse1(item.text) : item.text;
      // one .w per rendered token; data-i counts only TRANSLATABLE words:
      // standalone waqaf tokens get their own .wq span (no data-i), and
      // basmalah words at ayah 1 of non-1/9 surahs carry no data-i either —
      // so the kata-perkata index stays aligned with the wbw data (which
      // never counts pause marks and omits that basmalah)
      const words = text.split(' ').filter(Boolean);
      let wi = -1;
      let skippedBasmalah = 0;
      const spans = words.map((w) => {
        if (isWaqfToken(w)) return `<span class="wq">${escapeHtml(w)}</span>`;
        // basmalah words (the 4 tokens fmtVerse1 would strip) get no data-i
        if (isV1 && text.indexOf(BASMALAH) === 0 && skippedBasmalah < 4
          && BASMALAH.split(' ')[skippedBasmalah] === w) {
          skippedBasmalah += 1;
          return `<span class="w">${escapeHtml(w)}</span>`;
        }
        wi += 1;
        return `<span class="w" data-i="${wi}">${escapeHtml(w)}</span>`;
      });
      // playing class is rendered INTO the html so audio highlight survives
      // any re-render — DOM-added classes were lost to innerHTML replacement
      const cls = playingAyah && playingAyah.surah === surah && playingAyah.ayah === a ? ' playing' : '';
      html += `<span class="ayahgrp${cls}" data-ayah="${a}">`;
      html += spans.join(' ');
      // tight join: no separator space — the marker carries its own leading
      // hairline; at big fonts an explicit space widens the ayah↔number gap.
      // Latin digits are wrapped in .mn so the CSS can render them in the UI
      // font (they'd otherwise spill outside the ۝ ornament in Amiri Quran)
      html += `<span class="mark" data-sa="${surah}_${a}">۝<span class="mn">${num(a)}</span></span>`;
      // ayah separator: inline-block spacer of fixed em width — a normal
      // space would be stretched by text-align:justify, and that stretch
      // grows super-linearly at big fonts (0.27em at 15px -> 0.7em at 100px),
      // making ayat look farther apart the bigger the font
      html += '</span><span class="gap"></span>';
    });
    return html;
  }, [quran, surah, nomborArab, playingAyah, BASMALAH]);

  // ---------- line measurement ----------
  const measure = useCallback(() => {
    const flow = flowRef.current;
    if (!flow) return;
    const ftop = flow.getBoundingClientRect().top + window.scrollY;
    const lh = parseFloat(getComputedStyle(flow).lineHeight) || fontsize * 2.05;
    const lineMap = [];
    let cur = null;
    flow.querySelectorAll('.w, .mark').forEach((w) => {
      const top = w.getBoundingClientRect().top + window.scrollY;
      const q = Math.round((top - ftop) / (lh / 2)) / 2;
      if (!cur || q - cur.q > 0.25) {
        cur = { q, top, h: w.getBoundingClientRect().height, words: [], ayahs: [] };
        lineMap.push(cur);
      }
      cur.words.push(w);
      const g = w.closest('.ayahgrp');
      if (g) cur.ayahs.push(Number(g.dataset.ayah));
    });
    lineMap.forEach((L, i) => {
      L.i = i;
      L.firstAyah = L.ayahs.length ? L.ayahs[0] : 0;
    });
    lineMapRef.current = lineMap;
    return lineMap;
  }, [fontsize]);

  const lineIndexFirstOfAyah = useCallback((ayah) => {
    const lm = lineMapRef.current;
    for (let i = 0; i < lm.length; i++) if (lm[i].firstAyah === ayah) return i;
    for (let j = 0; j < lm.length; j++) if (lm[j].ayahs.indexOf(ayah) >= 0) return j;
    return -1;
  }, []);

  const setCursor = useCallback((idx, scroll) => {
    // NO band: the highlight exists ONLY while reciting (.ayahgrp.playing
    // in flowHTML). setCursor just syncs tbar/hash/marks/scroll position.
    if (audioRef.current) return;
    const flow = flowRef.current;
    const lm = lineMapRef.current;
    if (!flow || idx < 0 || idx >= lm.length) return;
    const L = lm[idx];
    if (scroll) window.scrollTo({ top: Math.max(0, L.top - 140), behavior: 'smooth' });
    // marker .done
    flow.querySelectorAll('.mark').forEach((m) => {
      const my = m.getBoundingClientRect().top + window.scrollY;
      m.classList.toggle('done', my < L.top);
    });
    const a = L.firstAyah || ayah;
    setTbar({ ref: `${surahList.Arabic_Language[String(surah)]} — ayat ${a}`, text: tafOf(surah, a) });
    history.replaceState(null, '', `#${surah}_${a}`);
  }, [surah, surahList, tafOf, ayah]);

  // Latin ayah digits are overlay-positioned on the ۝ ornament: a DOM Range
  // over the ornament's own text node gives its true inline box at the CURRENT
  // font size, so the digit stays centered inside the frame at every size
  // (Amiri Quran only composes Arabic digits into the ornament — Latin digits
  // otherwise spill outside it, looking "out of frame")
  const positionLatinDigits = useCallback(() => {
    const flow = flowRef.current;
    if (!flow) return;
    flow.querySelectorAll('.mark').forEach((m) => {
      const mn = m.querySelector('.mn');
      const orn = m.firstChild;
      if (!mn || !orn || orn.nodeType !== 3) return;
      const rg = document.createRange();
      rg.setStart(orn, 0);
      rg.setEnd(orn, 1);
      const r = rg.getBoundingClientRect();
      const mr = m.getBoundingClientRect();
      mn.style.left = `${r.left - mr.left + r.width / 2}px`;
      // the ring's mouth sits ~2/3 down its glyph box (measured at fs 15/30/100)
      mn.style.top = `${r.top - mr.top + r.height * 0.645}px`;
    });
  }, []);

  // position the Latin digit overlays after every flow innerHTML replacement:
  // React re-sets dangerouslySetInnerHTML on re-renders, which wipes inline
  // styles inside .flow, so a MutationObserver re-positions right after
  // each replacement (plus the layout effect for the initial mount)
  useLayoutEffect(() => {
    positionLatinDigits();
    const flow = flowRef.current;
    if (!flow || typeof MutationObserver === 'undefined') return undefined;
    const mo = new MutationObserver(() => positionLatinDigits());
    mo.observe(flow.querySelector('.flow') || flow, { childList: true });
    return () => mo.disconnect();
  }, [flowHTML, fontsize, nomborArab, positionLatinDigits]);

  // (re)measure after render / font / numeral / per-line change
  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => {
      const lm = measure();
      if (!lm || !lm.length) return;
      const idx = Math.max(0, Math.min(lineIdx, lm.length - 1));
      setCursor(idx, false);
    }));
    return () => cancelAnimationFrame(raf);
  }, [flowHTML, fontsize, measure, setCursor, lineIdx, nomborArab, perbaris]);

  // ---------- navigation ----------
  const navigate = useCallback((s, a, scroll = true, after) => {
    history.replaceState(null, '', `#${s}_${a}`);
    setHash(`${s}_${a}`);
    // navigating away (selector, ←/→, bookmarks) stops the recitation —
    // never leave audio playing on a surah you can no longer see.
    // refs only (no stale closures); band re-shows via setCursor below.
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null; // idle — audioElRef keeps the unlocked element
    }
    playingRef.current = null;
    setPlayingAyah(null);
    setGoAyah({ surah: s, ayah: a, scroll, after });
  }, []);

  useEffect(() => {
    if (!goAyah) return;
    const { surah: s, ayah: a, scroll, after } = goAyah;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      measure();
      const idx = lineIndexFirstOfAyah(a);
      if (idx >= 0) setCursor(idx, scroll);
      if (after) after();
      setGoAyah(null);
    }));
  }, [goAyah, measure, lineIndexFirstOfAyah, setCursor]);

  // hashchange (back/forward)
  useEffect(() => {
    const onHash = () => {
      const h = (location.hash || '').replace('#', '');
      const p = h.split('_').map(Number);
      if (p.length === 2 && p[0] >= 1 && p[0] <= 114 && p[1] >= 1 && p[1] <= ayatCount(p[0])) {
        setHash(h);
        setGoAyah({ surah: p[0], ayah: p[1], scroll: true });
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [ayatCount]);

  // ↑/↓ scroll one mushaf line WITHOUT moving or showing the highlight band:
  // the cursor band follows only word taps, [/] ayah jumps and audio-end —
  // arrow keys are pure line scrolling (like PageUp/Down over the mushaf)
  const scrollLine = (dir) => {
    const lm = lineMapRef.current;
    if (!lm.length) return;
    // line currently at the top of the viewport (or the last one above it)
    const y = window.scrollY + 140;
    let i = 0;
    for (let j = 0; j < lm.length; j++) {
      if (lm[j].top <= y) i = j;
      else break;
    }
    const n = Math.max(0, Math.min(i + dir, lm.length - 1));
    window.scrollTo({ top: Math.max(0, lm[n].top - 140), behavior: 'smooth' });
  };

  // ---------- audio ----------
  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      // NEVER discard the element: TV WebViews (TV Bro, Android TV) grant
      // autoplay only to the element the user's gesture started, so keeping
      // that one element unlocked is what lets the next recitation — and
      // every next ayat in the chain — keep playing. Desktop Chrome unlocks
      // the whole origin instead, which is why re-creating Audio() per ayat
      // worked there and silently died after ayat 1 on the TV.
      audioRef.current = null;
    }
    const pv = playingRef.current;
    if (pv) {
      playingRef.current = null;
      setPlayingAyah(null);
      // recitation ends: bring the cursor band back to where it stopped
      if (pv.surah === surah) {
        const idx = lineIndexFirstOfAyah(pv.ayah);
        if (idx >= 0) setCursor(idx, false);
      }
    }
  };

  const highlightAyah = useCallback((s, a) => {
    // highlight is REACT STATE (rendered into flowHTML): re-renders can't lose it
    playingRef.current = { surah: s, ayah: a };
    setPlayingAyah({ surah: s, ayah: a });
    setTbar({ ref: `${surahList.Arabic_Language[String(s)]} — ayat ${a}`, text: tafOf(s, a) });
    // follow the recitation: keep the playing ayah comfortably on screen
    requestAnimationFrame(() => {
      const g = flowRef.current?.querySelector(`.ayahgrp[data-ayah="${a}"]`);
      if (g && s === surah) {
        const top = g.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: Math.max(0, top - window.innerHeight * 0.3), behavior: 'smooth' });
      }
    });
  }, [surah, surahList, tafOf]);

  const playChain = useCallback((s, a) => {
    if (a > ayatCount(s)) { stopAudio(); return; }
    highlightAyah(s, a);
    const url = `${QARI_URLS[qari]}${pad3(s)}${pad3(a)}.mp3`;
    // reuse ONE persistent <audio>: TV browsers (TV Bro / Android TV WebView)
    // only allow playback on the element the user's gesture started, and most
    // TV boxes decode just one audio stream at a time — a NEW Audio() per ayat
    // was rejected on ayat 2+ (NotAllowedError) while desktop Chrome, which
    // unlocks the whole origin, kept working.
    let audio = audioElRef.current;
    if (!audio) { audio = new Audio(); audio.preload = 'auto'; audioElRef.current = audio; }
    audioRef.current = audio;
    let retried = false;
    audio.onended = () => playChain(s, a + 1);
    // TV Wi-Fi drops a fetch now and then: retry the ayat once before giving up
    audio.onerror = () => {
      if (audioRef.current !== audio) return;
      if (retried) { showToast('Audio gagal dimuatkan — semak sambungan'); return; }
      retried = true;
      audio.load();
      const rp = audio.play();
      if (rp && rp.catch) rp.catch(() => {});
    };
    audio.src = url;
    audio.load();
    // older TV WebViews' play() returns no promise — guard so .catch never throws
    const p = audio.play();
    if (p && p.catch) p.catch(() => showToast('Audio gagal dimuatkan — semak sambungan'));
  }, [qari, ayatCount, highlightAyah]);

  const reciteSurah = () => {
    if (audioRef.current) { stopAudio(); return; }
    playChain(surah, 1);
  };

  // ---------- bookmarks ----------
  const addBookmark = async (s, a) => {
    if (bookmarks.some((b) => b.surah === s && b.ayah === a)) { showToast('Penanda ini sudah wujud'); return; }
    await persistBookmark('add', s, a);
    showToast(`Penanda Ditambah: ${surahList.Arabic_Language[String(s)]} ${nomborArab ? toArab(a) : a}${signedIn ? ' ✓ disegerak' : ''}`);
  };
  const removeBookmark = async (i) => {
    const b = bookmarks[i];
    if (!b) return;
    await persistBookmark('remove', b.surah, b.ayah);
    showToast('Penanda dibuang');
  };
  const clearAll = async () => {
    await persistBookmark('clear');
    showToast(signedIn ? 'Semua penanda dipadam (pelayan + setempat)' : 'Semua penanda dipadam');
  };
  const exportBms = () => {
    const data = { app: 'Jom Ngaji Quran', exported: new Date().toISOString(), bookmarks };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'jomngaji-bookmarks.json';
    a.click();
    showToast('Penanda dieksport');
  };

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      // ---- remote BACK / Esc: close the top-most layer ----
      // Android TV remotes surface as key 'GoBack', Chrome TV keyCode 4,
      // webOS 461, Tizen 10009 — none of which a desktop keyboard sends.
      const isBack = e.key === 'Escape' || e.key === 'GoBack' || e.keyCode === 4 || e.keyCode === 461 || e.keyCode === 10009;
      if (isBack) {
        if (tag !== 'select' && tag !== 'input') {
          e.preventDefault();
          if (e.key !== 'Escape' && !tvMode) applyTv(true, true); // remote key seen: TV mode on
          if (wordPop) setWordPop(null);
          else if (waqPop) setWaqPop(null);
          else if (menu) setMenu(null);
          else if (setOpen) setSetOpen(false);
          else if (bmOpen) setBmOpen(false);
        }
        return;
      }
      // text forms keep native key handling
      if (tag === 'input' || tag === 'textarea') return;
      // ---- D-pad arrows ----
      const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
      // a collapsed <select> hands its arrows to focus travel — Enter still opens
      // the native option picker, and once open the picker eats the keys itself
      if (dir && tag === 'select') { e.preventDefault(); moveFocus(dir); return; }
      if (tag === 'select') return;
      if (dir) {
        const focusedCtrl = document.activeElement && document.activeElement !== document.body
          && document.activeElement.closest('button, select, a, input, label');
        // focus-travel beats reading shortcuts whenever a control/popup holds the context
        if (document.querySelector('.overlay.open') || menu || focusedCtrl) {
          e.preventDefault();
          moveFocus(dir);
          return;
        }
        // reading mode: arrows scroll the mushaf / switch surah
        if (e.key === 'ArrowDown') { e.preventDefault(); if (!audioRef.current) scrollLine(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); if (!audioRef.current) scrollLine(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); navigate(Math.min(surah + 1, 114), 1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); navigate(Math.max(surah - 1, 1), 1); }
        return;
      }
      // ---- OK with nothing focused: hand focus to the toolbar ----
      if (e.key === 'Enter' || e.keyCode === 23) {
        const focused = document.activeElement && document.activeElement !== document.body;
        if (!focused && !document.querySelector('.overlay.open')) {
          const first = document.querySelector('.nav select, .nav .btn');
          if (first) { e.preventDefault(); first.focus(); }
        }
        return;
      }
      if (e.key === ']') { e.preventDefault(); if (!audioRef.current) navigate(surah, Math.min(ayah + 1, ayatCount(surah))); }
      else if (e.key === '[') { e.preventDefault(); if (!audioRef.current) navigate(surah, Math.max(ayah - 1, 1)); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); setFontsize((f) => Math.min(f + STEP, MAXFS)); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); setFontsize((f) => Math.max(f - STEP, MINFS)); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // a just-opened modal greets the D-pad with focus on its close control
  useEffect(() => {
    if (!setOpen && !bmOpen) return;
    const t = setTimeout(() => {
      const panel = document.querySelector('.overlay.open .panel');
      const el = panel?.querySelector('.xbtn') || panel?.querySelector('button, select, input');
      el?.focus();
    }, 80);
    return () => clearTimeout(t);
  }, [setOpen, bmOpen]);

  // ---------- resize remeasure ----------
  useEffect(() => {
    let t;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        measure();
        setCursor(Math.min(lineIdx, lineMapRef.current.length - 1), false);
      }, 150);
    };
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); clearTimeout(t); };
  }, [measure, setCursor, lineIdx]);

  // close the word popup on ANY outside click (word, mark, nav, page background
  // — anywhere but inside the popup itself) / Escape / scroll; a right-click on
  // another word simply replaces it with that word's popup
  useEffect(() => {
    if (!wordPop) return;
    const onDoc = (e) => {
      if (!e.target.closest('.wordpop')) setWordPop(null);
    };
    const onKey = (e) => { if (e.key === 'Escape') setWordPop(null); };
    const onScroll = () => setWordPop(null);
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [wordPop]);

  // a stale word popup must never survive a surah/ayah change
  useEffect(() => { setWordPop(null); setWaqPop(null); }, [surah, ayah]);

  // close the waqaf popup on ANY outside click / Escape / scroll (same UX as wordPop)
  useEffect(() => {
    if (!waqPop) return;
    const onDoc = (e) => { if (!e.target.closest('.waqpop')) setWaqPop(null); };
    const onKey = (e) => { if (e.key === 'Escape') setWaqPop(null); };
    const onScroll = () => setWaqPop(null);
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [waqPop]);

  // ---------- flow clicks ----------
  // shared: open the waqaf-rule popup centred on the sign (works for both
  // click and right-click on a .wq)
  // popups are placed by an estimated box at open time, but the REAL size
  // (long Malay translations, the appended full ayah) is only known after
  // render — this re-clamps against the actual box so it always fits the
  // viewport, especially on phones
  const popRef = useRef(null);
  useLayoutEffect(() => {
    const el = popRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    el.style.left = `${Math.min(Math.max(8, el.offsetLeft), vw - w - 8)}px`;
    el.style.top = `${Math.min(Math.max(8, el.offsetTop), Math.max(8, vh - h - 8))}px`;
  }, [wordPop, waqPop, menu]);

  const openWaqPop = (wq) => {
    const info = WAQF_INFO[wq.textContent.trim()] || null;
    if (!info) return;
    const r = wq.getBoundingClientRect();
    const popW = 300;
    const popH = 170;
    let x = Math.min(Math.max(8, r.left + r.width / 2 - popW / 2), window.innerWidth - popW - 8);
    if (x < 8) x = 8;
    let y = r.bottom + 8;
    if (y + popH > window.innerHeight) y = Math.max(8, r.top - popH - 8);
    setWaqPop({ x, y, sign: wq.textContent.trim(), name: info.name, ms: info.ms });
  };

  const onFlowClick = (e) => {
    const mark = e.target.closest('.mark');
    if (mark) {
      const [s, a] = mark.dataset.sa.split('_').map(Number);
      const r = mark.getBoundingClientRect();
      setMenu({ x: Math.min(Math.max(8, r.left - 10), window.innerWidth - 170), y: r.bottom + 6, surah: s, ayah: a });
      return;
    }
    // click a waqaf sign -> explain its rule (like the word popup does)
    const wq = e.target.closest('.wq');
    if (wq) {
      e.preventDefault();
      openWaqPop(wq);
      return;
    }
    const w = e.target.closest('.w');
    if (w) {
      const top = w.getBoundingClientRect().top + window.scrollY;
      const lm = lineMapRef.current;
      let best = -1, bestD = Infinity;
      lm.forEach((L) => {
        const d = Math.abs(L.top - top);
        if (d < bestD) { bestD = d; best = L.i; }
      });
      if (best >= 0) setCursor(best, false);
    }
  };

  // ---------- word-by-word translation (kata perkata) ----------
  // right-click a word -> popup with the word, transliteration, Malay gloss
  // (converted from Indonesian quranwbw data) + full Basmeih ayah below.
  // right-click a WAQAF sign -> the same rule popup as a left click
  const onFlowContextMenu = (e) => {
    const wq = e.target.closest('.wq');
    if (wq) {
      e.preventDefault();
      openWaqPop(wq);
      return;
    }
    const w = e.target.closest('.w');
    if (!w) return;
    e.preventDefault();
    const grp = w.closest('.ayahgrp');
    if (!grp) return;
    const a = Number(grp.dataset.ayah);
    const i = Number(w.dataset.i);
    const entry = wbw && wbw[String(surah)] && wbw[String(surah)][String(a)]
      ? wbw[String(surah)][String(a)][i] : null;
    const r = w.getBoundingClientRect();
    const popW = 300;
    const popH = 210;
    let x = Math.min(Math.max(8, r.left + r.width / 2 - popW / 2), window.innerWidth - popW - 8);
    if (x < 8) x = 8;
    let y = r.bottom + 8;
    if (y + popH > window.innerHeight) y = Math.max(8, r.top - popH - 8);
    setWordPop({
      x, y,
      word: w.textContent,
      translit: entry && entry.t ? entry.t : '',
      ms: entry && entry.m ? entry.m : '',
      en: entry && entry.e ? entry.e : '',
      ref: `${surahList.Arabic_Language[String(surah)]} — ayat ${a}`,
      ayahText: tafOf(surah, a),
    });
  };

  // close verse menu on outside click
  useEffect(() => {
    const onDoc = (e) => {
      if (!e.target.closest('.mark') && !e.target.closest('.vmenu')) setMenu(null);
    };
    document.addEventListener('click', onDoc);
    return () => document.removeEventListener('click', onDoc);
  }, []);

  // ---------- derived render bits ----------
  const surahName = surahList.Arabic_Language[String(surah)];
  const surahEng = surahList.English_Translation[String(surah)] || '';
  const num = (n) => (nomborArab ? toArab(n) : n);

  const IconBtn = ({ title, label, onClick, children, className = '' }) => (
    <button className={`btn ${className}`} type="button" title={title} aria-label={label} onClick={onClick}>
      {children}
    </button>
  );

  return (
    <div className="container">
      <nav className="nav" aria-label="Kawalan utama">
        <select
          aria-label="Pilih surah"
          value={String(surah)}
          onChange={(e) => navigate(Number(e.target.value), 1)}
        >
          {Array.from({ length: 114 }, (_, i) => i + 1).map((k) => (
            <option key={k} value={k}>{k}. {surahList.Arabic_Language[String(k)]}</option>
          ))}
        </select>

        <IconBtn title="Besarkan font ( + )" label="Besarkan font" onClick={() => setFontsize((f) => Math.min(f + STEP, MAXFS))}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <text x="3" y="17" fontSize="15" fontWeight="700" fill="currentColor" stroke="none">A</text>
            <path d="M16 5v8M12 9h8" />
          </svg>
        </IconBtn>
        <IconBtn title="Kecilkan font ( − )" label="Kecilkan font" onClick={() => setFontsize((f) => Math.max(f - STEP, MINFS))}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <text x="3" y="17" fontSize="15" fontWeight="700" fill="currentColor" stroke="none">A</text>
            <path d="M12 9h8" />
          </svg>
        </IconBtn>

        <IconBtn title="Penanda" label="Penanda" onClick={() => setBmOpen(true)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M6 3h12v18l-6-4-6 4z" />
          </svg>
        </IconBtn>
        <IconBtn title="Tetapan" label="Tetapan" onClick={() => setSetOpen(true)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" />
          </svg>
        </IconBtn>
        <IconBtn title={playingAyah ? 'Henti bacaan' : 'Baca surah'} label={playingAyah ? 'Henti bacaan' : 'Baca surah'} onClick={reciteSurah}>
          {playingAyah
            ? <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="6" y="6" width="12" height="12" rx="1" /></svg>
            : <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M8 5v14l11-7z" /></svg>}
        </IconBtn>

      </nav>

      <main>
        <section className="surahhead">
          <h1 className="sname">{surahName}</h1>
          <div className="smeta">{surahEng} · {ayatCount(surah)} ayat</div>
        </section>
        {surah !== 1 && surah !== 9 && <div className="basmalah">{BASMALAH}</div>}
        {/* no cursor band: the ONLY highlight is the playing-ayah highlight
            rendered into flowHTML by the audio chain (.ayahgrp.playing) */}
        <div className="qurantext" data-latin={nomborArab ? 'off' : 'on'} data-perbaris={perbaris ? 'on' : 'off'} ref={flowRef} onClick={onFlowClick} onContextMenu={onFlowContextMenu}>
          <div className="flow" dangerouslySetInnerHTML={{ __html: flowHTML }} />
        </div>
      </main>

      <footer className="page">
        <div className="kbd">{tvMode
          ? 'Remote: ↑/↓ skrol · ←/→ surah · OK = fokus & pilih · Back = tutup'
          : '↑ / ↓ skrol · [ / ] ayah · ← / → surah · + / − font · klik kata waqaf: hukum berhenti · klik kanan kata: terjemahan kata perkata'}</div>
        <div>sumbangan teks: <a href="https://tanzil.net" target="_blank" rel="noopener">tanzil.net</a> v1.2.2</div>
      </footer>

      {/* translation bar */}
      <div className="tbar" aria-live="polite">
        <div className="tref">{tbar?.ref}</div>
        <div className="ttext" dangerouslySetInnerHTML={{ __html: tbar?.text ? fmtTerjemah(tbar.text) : '' }} />
      </div>

      {/* word popup: kata-perkata translation of the right-clicked word */}
      {wordPop && (
        <div className="wordpop" ref={popRef} style={{ left: wordPop.x, top: wordPop.y }} role="dialog" aria-label="Terjemahan kata">
          <div className="wp-ar" dir="rtl">{wordPop.word}</div>
          {wordPop.translit && <div className="wp-tr">{wordPop.translit}</div>}
          {wordPop.ms && <div className="wp-ms"><span className="wp-lbl">Melayu</span><span>{wordPop.ms}</span></div>}
          {wordPop.en && <div className="wp-en"><span className="wp-lbl">Inggeris</span><span>{wordPop.en}</span></div>}
          <div className="wp-ayah">
            <span className="wp-ref">{wordPop.ref} (Basmeih)</span>
            <span className="wp-text">{wordPop.ayahText}</span>
          </div>
          <button className="wp-x" type="button" aria-label="Tutup" onClick={() => setWordPop(null)}>&times;</button>
        </div>
      )}

      {/* waqaf popup: tanda berhenti — the rule for the clicked pause sign */}
      {waqPop && (
        <div className="wordpop waqpop" ref={popRef} style={{ left: waqPop.x, top: waqPop.y }} role="dialog" aria-label="Tanda waqaf">
          <div className="wp-ar wq-sign" dir="rtl">{waqPop.sign}</div>
          <div className="wp-ms wq-name">{waqPop.name}</div>
          <div className="wq-ms">{waqPop.ms}</div>
          <button className="wp-x" type="button" aria-label="Tutup" onClick={() => setWaqPop(null)}>&times;</button>
        </div>
      )}

      {/* verse menu */}
      {menu && (
        <div className="vmenu" ref={popRef} style={{ left: menu.x, top: menu.y }} role="menu">
          <button type="button" role="menuitem" onClick={() => { addBookmark(menu.surah, menu.ayah); setMenu(null); }}>🔖 Tambah Penanda</button>
          <button type="button" role="menuitem" onClick={() => { const { surah: s, ayah: a } = menu; setMenu(null); stopAudio(); playChain(s, a); }}>▶ Bacakan Ayat</button>
        </div>
      )}

      {/* settings modal */}
      <div className={`overlay${setOpen ? ' open' : ''}`} role="dialog" aria-modal="true" aria-label="Tetapan"
        onClick={(e) => { if (e.target.classList.contains('overlay')) setSetOpen(false); }}>
        <div className="panel">
          <header>
            <span className="title">Tetapan</span>
            <button className="xbtn" type="button" onClick={() => setSetOpen(false)}>&times;</button>
          </header>
          <div className="panel-body">
            {/* ---- account: sign-in lives here, not in the nav ---- */}
            <div className="set-sect">
              <div className="set-lbl">Akaun</div>
              {signedIn ? (
                <div className="acct">
                  {session.user.image && <img className="avatar" src={session.user.image} alt="" />}
                  <span className="who">{session.user.name || session.user.email}</span>
                  <button className="btn-danger" type="button" onClick={() => signOut()}>Keluar</button>
                </div>
              ) : (
                <div className="oauth">
                  <button className="oauth-btn google" type="button" onClick={() => signIn('google')}>
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                      <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.2-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l-.1.1 2.3 1.8.2.1c1.9-1.8 3-4.4 3-7.9z"/>
                      <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5l-.1.1-2.9 2.2v.1C3.2 21.3 7.3 24 12 24z"/>
                      <path fill="#FBBC05" d="M5.2 14.4c-.3-.8-.4-1.6-.4-2.4s.2-1.7.4-2.4V9.5L2 7.2c-.9 1.7-1.4 3.6-1.4 5.8s.5 4.1 1.4 5.8l3.2-2.4z"/>
                      <path fill="#EA4335" d="M12 4.8c2.2 0 3.7.9 4.6 1.7l3.3-3.2C17.9 1.5 15.2 0 12 0 7.3 0 3.2 2.7 1.4 6.7l3.2 2.5c1-2.9 3.6-4.4 7.4-4.4z"/>
                    </svg>
                    <span>Google</span>
                  </button>
                  <button className="oauth-btn github" type="button" onClick={() => signIn('github')}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                      <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.6-2-1.6-2-1.2-.8.1-.8.1-.8 1.4 0 2.1 1.4 2.1 1.4 1.2 2.1 3.1 1.5 3.9 1.1.1-1.1.5-1.8.9-2.3-3.1-.3-6.3-1.6-6.3-7 0-1.5.5-2.7 1.4-3.7-.2-.4-.6-1.7.1-3.5 0 0 1.1-.4 3.7 1.4a13 13 0 0 1 6.8 0c2.6-1.8 3.7-1.4 3.7-1.4.7 1.8.3 3.1.1 3.5.9 1 1.4 2.2 1.4 3.7 0 5.5-3.3 6.7-6.4 7 .5.4 1 1.2 1 2.3v3.4c0 .3.2.7.8.6A12 12 0 0 0 12 .3"/>
                    </svg>
                    <span>GitHub</span>
                  </button>
                  <div className="acct-note">Log masuk untuk menyegerak penanda merentas peranti</div>
                </div>
              )}
            </div>

            {/* ---- mushaf ---- */}
            <div className="set-sect">
              <div className="set-lbl">Mushaf</div>
              <div className="fstep">
                <button className="btn" type="button" title="Kecilkan font ( − )" aria-label="Kecilkan font" onClick={() => setFontsize((f) => Math.max(f - STEP, MINFS))}>−</button>
                <span className="fsreadout">{fontsize}px</span>
                <button className="btn" type="button" title="Besarkan font ( + )" aria-label="Besarkan font" onClick={() => setFontsize((f) => Math.min(f + STEP, MAXFS))}>+</button>
              </div>
              <div className="form-check">
                <input id="cbTerj" type="checkbox" checked={terjemah} onChange={(e) => { setTerjemah(e.target.checked); lsSet('enableTerjemah', e.target.checked ? '1' : '0'); }} />
                <label htmlFor="cbTerj">Terjemahan</label>
              </div>
              <div className="form-check">
                <input id="cbArab" type="checkbox" checked={nomborArab} onChange={(e) => { setNomborArab(e.target.checked); lsSet('nomborArab', e.target.checked ? '1' : '0'); }} />
                <label htmlFor="cbArab">Nombor Ayat Arab</label>
              </div>
              <div className="form-check">
                <input id="cbBaris" type="checkbox" checked={perbaris} onChange={(e) => { setPerbaris(e.target.checked); lsSet('perbaris', e.target.checked ? '1' : '0'); }} />
                <label htmlFor="cbBaris">Satu Ayat Satu Baris</label>
              </div>
            </div>

            {/* ---- tema ---- */}
            <div className="set-sect">
              <div className="set-lbl">Tema</div>
              <div className="seg" role="radiogroup" aria-label="Tema">
                <button type="button" className={tema === 'cerah' ? 'on' : ''} aria-pressed={tema === 'cerah'} onClick={() => applyTema('cerah')}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                  </svg>
                  Cerah
                </button>
                <button type="button" className={tema === 'gelap' ? 'on' : ''} aria-pressed={tema === 'gelap'} onClick={() => applyTema('gelap')}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                  </svg>
                  Gelap
                </button>
                <button type="button" className={tema === 'warisan' ? 'on' : ''} aria-pressed={tema === 'warisan'} onClick={() => applyTema('warisan')}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 2l2.4 5.6L20 10l-5.6 2.4L12 18l-2.4-5.6L4 10l5.6-2.4z" />
                    <path d="M5 19.5L3.5 21M19 19.5L20.5 21" />
                  </svg>
                  Warisan
                </button>
              </div>
            </div>

            {/* ---- qari ---- */}
            <div className="set-sect">
              <label className="set-lbl" htmlFor="selqari">Qari</label>
              <select id="selqari" value={qari} onChange={(e) => { setQari(e.target.value); lsSet('qari', e.target.value); }}>
                {QARIS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              </select>
            </div>

            {/* ---- app / PWA / TV ---- */}
            <div className="set-sect">
              <div className="set-lbl">Aplikasi</div>
              <div className="form-check">
                <input id="cbTv" type="checkbox" checked={tvMode} onChange={(e) => applyTv(e.target.checked, true)} />
                <label htmlFor="cbTv">Mod TV — navigasi remote (D-pad)</label>
              </div>
              {installEvt ? (
                <div className="install-row">
                  <button
                    className="btn-sub"
                    type="button"
                    onClick={async () => {
                      installEvt.prompt();
                      const { outcome } = await installEvt.userChoice;
                      if (outcome === 'accepted') showToast('Aplikasi dipasang ke skrin utama');
                      setInstallEvt(null);
                    }}
                  >
                    ⤓ Pasang App (PWA)
                  </button>
                </div>
              ) : (
                <div className="pwa-note">
                  {installed ? 'App dipasang — berjalan secara standalone' : 'Tambah ke skrin utama melalui menu pelayar (Add to Home Screen) untuk mod offline'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* bookmarks modal */}
      <div className={`overlay${bmOpen ? ' open' : ''}`} role="dialog" aria-modal="true" aria-label="Penanda"
        onClick={(e) => { if (e.target.classList.contains('overlay')) setBmOpen(false); }}>
        <div className="panel">
          <header>
            <button className="btn-danger" type="button" onClick={clearAll}>Padam Semua</button>
            <span className="title">Penanda</span>
            <button className="xbtn" type="button" onClick={() => setBmOpen(false)}>&times;</button>
          </header>
          <div className="panel-body">
            <div className="bmsync">
              {!signedIn
                ? 'Log masuk untuk menyegerak penanda merentas peranti'
                : syncFailed
                  ? 'Penyegerakan tidak tersedia — penanda setempat sahaja'
                  : `Disegerak merentas peranti — ${session.user.provider || 'oauth'}`}
            </div>
            {bookmarks.length === 0 ? (
              <div className="empty">(tiada penanda)</div>
            ) : (
              <ul className="bmlist">
                {bookmarks.map((b, i) => (
                  <li key={`${b.surah}_${b.ayah}`}>
                    <a href="#" className="bm-del" onClick={(e) => { e.preventDefault(); removeBookmark(i); }}>✕</a>
                    <a href="#" onClick={(e) => { e.preventDefault(); setBmOpen(false); navigate(b.surah, b.ayah); }}>
                      {surahList.Arabic_Language[String(b.surah)]} - {num(b.ayah)}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <footer>
            <button className="btn-sub" type="button" onClick={exportBms}>Eksport</button>
          </footer>
        </div>
      </div>

      <div className={`toast${toast ? ' show' : ''}`} role="status">{toast}</div>
    </div>
  );
}
