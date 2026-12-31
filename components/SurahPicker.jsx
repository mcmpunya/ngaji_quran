'use client';

// SurahPicker — the searchable "select2"-style surah dropdown used by both the
// mushaf reader toolbar and the Sinema control bar (replaces the plain
// <select> that could only be scrolled through 114 Arabic-titled rows).
// Each row shows the surah in ARABIC + Malay: number, latin name, Malay
// meaning, ayat count — and the search box filters as you type across ALL of
// them: type "lembu" -> Al-Baqarah, "ikhlas" -> Al-Ikhlas, "٦" / "6" ->
// surah 6, "فاتحة" -> Al-Fatihah, "the cow" still matches the English field.
//
// TV remote: OK opens, type (or don't), ↓/↑ walk the list, OK picks,
// Back/Esc closes — the panel owns its keys (stopPropagation) so the page's
// own handlers never see them while it is open. Mouse: click a row; click
// outside closes. When closed the trigger is a plain focusable button, so
// every focus-travel mechanism in both pages keeps working.
//
// `up` renders the panel ABOVE the trigger (the Sinema bar sits at the
// bottom of the screen; the mushaf toolbar is at the top and opens down).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MALAY_NAMES } from '../lib/surah-ms';

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const toArab = (n) => String(n).split('').map((d) => AR_DIGITS[+d]).join('');

// search normalisation: lowercase, strip Arabic diacritics/tatweel, fold the
// apostrophes/hyphens of transliterations ("Ali 'Imran" == "ali imran") and
// Arabic-Indic digits to western ones so any keyboard can search
const norm = (s) => String(s || '').toLowerCase()
  .replace(/[\u064B-\u065F\u0640]/g, '')
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/['’ʼ`]/g, ' ')
  .replace(/[-–—_.]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export default function SurahPicker({ surahList, value, onChange, up = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const btnRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const ayatCount = useCallback((k) => Number(surahList.ayat_count[String(k)]) || 0, [surahList]);

  // the searchable index — one entry per surah, all fields pre-normalised
  const rows = useMemo(() => Array.from({ length: 114 }, (_, i) => {
    const k = i + 1;
    const latin = surahList.Anglicized_Name[String(k)] || '';
    const arabic = surahList.Arabic_Language[String(k)] || '';
    const ms = MALAY_NAMES[k] || surahList.English_Translation[String(k)] || '';
    return {
      k, latin, arabic, ms, count: ayatCount(k),
      hay: norm(`${k} ${latin} ${ms} ${arabic} ${surahList.English_Translation[String(k)] || ''}`),
    };
  }), [surahList, ayatCount]);

  const filtered = useMemo(() => {
    const q = norm(query);
    if (!q) return rows;
    const qs = q.split(' ');
    return rows.filter((r) => qs.every((w) => r.hay.includes(w)));
  }, [rows, query]);

  // keep the highlight valid whenever the filter shrinks under it
  useEffect(() => { if (active >= filtered.length) setActive(Math.max(0, filtered.length - 1)); }, [filtered.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // scroll the highlighted row into view (D-pad walking a 114-row list)
  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => {
      listRef.current?.querySelector('.act')?.scrollIntoView({ block: 'nearest' });
    }, 0);
    return () => clearTimeout(t);
  }, [active, open]);

  // open the panel on the CURRENT surah
  const openPanel = useCallback(() => {
    setOpen(true); setQuery('');
    const idx = filtered.findIndex((r) => r.k === value);
    setActive(idx < 0 ? 0 : idx);
    // list must render before it can be scrolled to the current row
    setTimeout(() => {
      inputRef.current?.focus();
      listRef.current?.querySelector('.cur')?.scrollIntoView({ block: 'center' });
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, filtered]);

  const close = useCallback((refocus = true) => {
    setOpen(false); setQuery('');
    if (refocus) btnRef.current?.focus();
  }, []);

  const pick = useCallback((k) => {
    close(true);
    if (k !== value) onChange(k);
  }, [close, onChange, value]);

  // click outside closes the panel
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (!rootRef.current?.contains(e.target)) close(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open, close]);

  // the panel OWNS its keys (arrows / Enter / Back-Esc) and stops them from
  // bubbling to the page handlers while it is open; every other key falls
  // through to the focused search input natively
  const onPanelKey = (e) => {
    const isBack = e.key === 'Escape' || e.key === 'GoBack' || e.keyCode === 4 || e.keyCode === 461 || e.keyCode === 10009;
    if (isBack) { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault(); e.stopPropagation();
      const n = filtered.length;
      if (!n) return;
      let i = active;
      if (e.key === 'ArrowDown') i = Math.min(i + 1, n - 1);
      else if (e.key === 'ArrowUp') i = Math.max(i - 1, 0);
      else if (e.key === 'Home') i = 0;
      else if (e.key === 'End') i = n - 1;
      else i = Math.max(0, Math.min(i + (e.key === 'PageDown' ? 8 : -8), n - 1));
      setActive(i);
      listRef.current?.querySelector('.act')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (e.key === 'Enter' || e.keyCode === 23) {
      const r = filtered[active];
      if (r) { e.preventDefault(); e.stopPropagation(); pick(r.k); }
      return;
    }
    // anything else (typing, Tab): swallow the event so the page handlers
    // stay quiet while the panel is open, but let the input behave natively
    e.stopPropagation();
  };

  const cur = rows[value - 1] || rows[0];

  return (
    <div className={`spick${up ? ' up' : ''}`} ref={rootRef}>
      <button
        type="button" ref={btnRef} className="spick-btn" title="Pilih surah — carian nama Arab / Melayu"
        aria-haspopup="listbox" aria-expanded={open}
        onClick={() => (open ? close(true) : openPanel())}
      >
        <span className="sp-num" aria-hidden="true">{toArab(cur.k)}</span>
        <bdi className="sp-ar" dir="rtl">{cur.arabic}</bdi>
        <span className="sp-caret" aria-hidden="true"><svg viewBox="0 0 12 12" width="10" height="10"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></span>
      </button>

      {open && (
        <div className="spick-panel" role="listbox" aria-label="Senarai surah" onKeyDown={onPanelKey}>
          <input
            ref={inputRef} className="sp-search" type="text" value={query}
            placeholder="Cari surah — nama Melayu / Arab / nombor…"
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            aria-label="Cari surah" spellCheck={false} autoComplete="off"
          />
          <div className="sp-list" ref={listRef}>
            {filtered.map((r, i) => (
              <div
                key={r.k} role="option" aria-selected={r.k === value}
                className={`sp-item${r.k === value ? ' cur' : ''}${i === active ? ' act' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(r.k)}
              >
                <span className="sp-num" aria-hidden="true">{toArab(r.k)}</span>
                <span className="sp-latin">{r.latin}</span>
                <span className="sp-ms">{r.ms}</span>
                <span className="sp-cnt">{r.count} ayat</span>
                <bdi className="sp-ar" dir="rtl">{r.arabic}</bdi>
              </div>
            ))}
            {!filtered.length && <div className="sp-empty">Tiada surah dijumpai — cuba nama lain</div>}
          </div>
        </div>
      )}
    </div>
  );
}
