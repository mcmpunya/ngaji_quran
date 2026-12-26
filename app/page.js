import fs from 'fs';
import path from 'path';
import MushafReader from '../components/MushafReader';

export default function Home() {
  const read = (rel) =>
    JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'data', rel), 'utf8'));

  const quran = read('quran.json');
  const surahList = read('surah.json');
  const tafsir = read('taf.json');

  return <MushafReader quran={quran} surahList={surahList} tafsir={tafsir} />;
}
