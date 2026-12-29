import fs from 'fs';
import path from 'path';
import Sinema from '../../components/Sinema';

export const metadata = {
  title: 'Sinema — Jom Ngaji Quran',
  description: 'Bacaan ayat demi ayat berlatar video panorama dengan terjemahan Melayu',
};

export default function SinemaPage() {
  const read = (rel) =>
    JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'data', rel), 'utf8'));

  const quran = read('quran.json');
  const surahList = read('surah.json');
  const tafsir = read('taf.json');

  return <Sinema quran={quran} surahList={surahList} tafsir={tafsir} />;
}
