// Cinema (sinema / /sinema) shared bits: the curated background-video list and
// the YouTube URL parser. Shared by the Sinema component and the Tetapan
// (settings) page so both offer the same backgrounds.

// background videos — all verified embeddable (YouTube oembed 200)
export const VIDEOS = [
  ['Af0lXvKfW64', 'Kaaba — malam'],
  ['bD9kyaP_PUI', 'Makkah — senja'],
  ['AKeUssuu3Is', 'Panorama alam 4K'],
  ['KLuTLF3x9sA', 'Norway 4K'],
  ['IfpBeJQWg00', 'Gunung & ngarai 4K'],
  ['K9g4tgKCB9g', 'BBC Earth — alam'],
];

// accept a full URL (watch/youtu.be/shorts/embed/live) or a bare 11-char ID
export const parseYT = (u) => {
  const s = String(u || '').trim();
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(s) ? s : null;
};
