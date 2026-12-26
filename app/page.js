import fs from 'fs';
import path from 'path';
import MushafReader from '../components/MushafReader';

export default function Home() {
  const read = (rel) =>
    JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'data', rel), 'utf8'));

  const quran = read('quran.json');
  const surahList = read('surah.json');
  const tafsir = read('taf.json');
  let wbwData = null;
  try {
    // kata-perkata data is large (~4MB); shipped but optional in the UI
    wbwData = read('wbw.json');
  } catch {
    wbwData = null;
  }

  return <MushafReader quran={quran} surahList={surahList} tafsir={tafsir} wbw={wbwData} />;
}
