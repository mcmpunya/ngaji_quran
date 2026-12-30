'use client';

// Tetapan — the standard SETTINGS PAGE (replaces the old settings popup:
// popups + inner scrollbars are miserable with a TV remote, a plain page the
// D-pad can walk through is not). Everything the app persists lives here in
// one column: account, mushaf, tema, qari, the cinema (sinema) background,
// and app/PWA toggles.
//
// All values are written straight to localStorage — the reader and the
// sinema page re-read them on mount, so nothing else needs to change.

import { useCallback, useEffect, useRef, useState } from 'react';
import { signIn, signOut, useSession } from 'next-auth/react';
import { QARIS } from '../../lib/qaris';
import { VIDEOS, parseYT } from '../../lib/cinema';

const MINFS = 10, MAXFS = 100, STEP = 5;
const TR_SIZES = [['kecil', 'Kecil'], ['sedang', 'Sedang'], ['besar', 'Besar']];

export default function TetapanPage() {
  const ls = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };

  const { data: session } = useSession();
  const signedIn = !!session?.user;

  const [qari, setQari] = useState('3');
  const [fontsize, setFontsize] = useState(15);
  const [terjemah, setTerjemah] = useState(true);
  const [nomborArab, setNomborArab] = useState(true);
  const [perbaris, setPerbaris] = useState(false);
  const [tema, setTema] = useState('cerah');
  const [tvMode, setTvMode] = useState(false);
  const [videoId, setVideoId] = useState(VIDEOS[0][0]);
  const [customUrl, setCustomUrl] = useState('');
  const [ytSound, setYtSound] = useState(false);
  const [trSize, setTrSize] = useState('sedang'); // sinema translation size
  const [installEvt, setInstallEvt] = useState(null);
  const [installed, setInstalled] = useState(false);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);

  const showToast = useCallback((m) => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2200);
  }, []);

  // ---------- load current values + PWA bits ----------
  useEffect(() => {
    setQari(ls('qari', '3'));
    setFontsize(Number(ls('fontsize', 15)) || 15);
    setTerjemah(ls('enableTerjemah', '1') === '1');
    setNomborArab(ls('nomborArab', '1') === '1');
    setPerbaris(ls('perbaris', '0') === '1');
    const t = ls('tema', 'cerah');
    setTema(['gelap', 'warisan'].includes(t) ? t : 'cerah');
    setTvMode(ls('tvMode', '') === '1');
    setYtSound(ls('cinemaYtSound', '0') === '1');
    const ts = ls('cinemaTrSize', 'sedang');
    if (TR_SIZES.some(([v]) => v === ts)) setTrSize(ts);
    const v = parseYT(ls('cinemaVideo', ''));
    if (v) setVideoId(v);

    const onPrompt = (e) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches
      || navigator.standalone === true;
    setInstalled(Boolean(standalone));
    const onInstalled = () => { setInstalled(true); setInstallEvt(null); };
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- writers ----------
  const applyTema = (t) => {
    setTema(t);
    lsSet('tema', t);
    document.documentElement.setAttribute('data-theme', t);
  };

  // font size: localStorage always; signed-in gets a debounced server push
  const pushFontRef = useRef(null);
  const stepFont = (d) => {
    setFontsize((f) => {
      const nf = Math.max(MINFS, Math.min(f + d, MAXFS));
      lsSet('fontsize', nf);
      return nf;
    });
  };
  useEffect(() => {
    if (!signedIn) return;
    clearTimeout(pushFontRef.current);
    pushFontRef.current = setTimeout(() => {
      fetch('/api/prefs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fontSize: fontsize }),
      }).catch(() => {});
    }, 1200);
  }, [fontsize, signedIn]);

  const applyCustom = () => {
    const id = parseYT(customUrl);
    if (!id) { showToast('Pautan YouTube tidak dikenali'); return; }
    setVideoId(id);
    lsSet('cinemaVideo', id);
    setCustomUrl('');
    showToast('Latar video sinema dikemas kini');
  };

  return (
    <div className="tetapan">
      <header className="tp-top">
        <a className="btn" href="/" title="Kembali ke mushaf">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
          <span className="btxt">Mushaf</span>
        </a>
        <a className="btn" href="/sinema" title="Mod sinema — bacaan berlatar video">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 5v14M17 5v14" /></svg>
          <span className="btxt">Sinema</span>
        </a>
        <span className="tp-title">Tetapan</span>
      </header>
      <p className="tp-sub">Semua tetapan aplikasi — mushaf, sinema dan TV</p>

      {/* ---- account ---- */}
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
                <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.2-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l-.1.1 2.3 1.8.2.1c1.9-1.8 3-4.4 3-7.9z" />
                <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5l-.1.1-2.9 2.2v.1C3.2 21.3 7.3 24 12 24z" />
                <path fill="#FBBC05" d="M5.2 14.4c-.3-.8-.4-1.6-.4-2.4s.2-1.7.4-2.4V9.5L2 7.2c-.9 1.7-1.4 3.6-1.4 5.8s.5 4.1 1.4 5.8l3.2-2.4z" />
                <path fill="#EA4335" d="M12 4.8c2.2 0 3.7.9 4.6 1.7l3.3-3.2C17.9 1.5 15.2 0 12 0 7.3 0 3.2 2.7 1.4 6.7l3.2 2.5c1-2.9 3.6-4.4 7.4-4.4z" />
              </svg>
              <span>Google</span>
            </button>
            <button className="oauth-btn github" type="button" onClick={() => signIn('github')}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.6-2-1.6-2-1.2-.8.1-.8.1-.8 1.4 0 2.1 1.4 2.1 1.4 1.2 2.1 3.1 1.5 3.9 1.1.1-1.1.5-1.8.9-2.3-3.1-.3-6.3-1.6-6.3-7 0-1.5.5-2.7 1.4-3.7-.2-.4-.6-1.7.1-3.5 0 0 1.1-.4 3.7 1.4a13 13 0 0 1 6.8 0c2.6-1.8 3.7-1.4 3.7-1.4.7 1.8.3 3.1.1 3.5.9 1 1.4 2.2 1.4 3.7 0 5.5-3.3 6.7-6.4 7 .5.4 1 1.2 1 2.3v3.4c0 .3.2.7.8.6A12 12 0 0 0 12 .3" />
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
          <button className="btn" type="button" title="Kecilkan font ( − )" aria-label="Kecilkan font" onClick={() => stepFont(-STEP)}>−</button>
          <span className="fsreadout">{fontsize}px</span>
          <button className="btn" type="button" title="Besarkan font ( + )" aria-label="Besarkan font" onClick={() => stepFont(STEP)}>+</button>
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

      {/* ---- sinema ---- */}
      <div className="set-sect">
        <div className="set-lbl">Sinema — latar video</div>
        <select aria-label="Video latar sinema" value={videoId} onChange={(e) => { setVideoId(e.target.value); lsSet('cinemaVideo', e.target.value); }}>
          {VIDEOS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <div className="curl">
          <input
            type="url" placeholder="Pautan YouTube lain…" value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') applyCustom(); }}
            aria-label="Pautan YouTube tersuai"
          />
          <button className="btn" type="button" onClick={applyCustom} title="Guna pautan ini sebagai latar">Set</button>
        </div>
        {/* sinema translation size — read by /sinema on mount (auto-fit caps
            at a preset share of the window height, so longer text still fits) */}
        <div className="set-lbl sub">Saiz terjemahan sinema</div>
        <div className="seg" role="radiogroup" aria-label="Saiz terjemahan sinema">
          {TR_SIZES.map(([v, n]) => (
            <button key={v} type="button" className={trSize === v ? 'on' : ''} aria-pressed={trSize === v} onClick={() => { setTrSize(v); lsSet('cinemaTrSize', v); }}>
              <span aria-hidden="true" style={{ fontSize: v === 'kecil' ? 12 : v === 'sedang' ? 15 : 18 }}>{n}</span>
            </button>
          ))}
        </div>
        <div className="form-check">
          <input id="cbYt" type="checkbox" checked={ytSound} onChange={(e) => { setYtSound(e.target.checked); lsSet('cinemaYtSound', e.target.checked ? '1' : '0'); }} />
          <label htmlFor="cbYt">Bunyi video latar (maraikan bacaan)</label>
        </div>
      </div>

      {/* ---- app / PWA / TV ---- */}
      <div className="set-sect">
        <div className="set-lbl">Aplikasi</div>
        <div className="form-check">
          <input id="cbTv" type="checkbox" checked={tvMode} onChange={(e) => {
            setTvMode(e.target.checked);
            lsSet('tvMode', e.target.checked ? '1' : '0');
            document.documentElement.setAttribute('data-tv', e.target.checked ? 'on' : 'off');
          }} />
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

      <footer className="tp-foot">
        <a href="/">← Kembali ke mushaf</a>
      </footer>

      <div className={`toast${toast ? ' show' : ''}`} role="status">{toast}</div>
    </div>
  );
}
