import './globals.css';
import Providers from '../components/Providers';
import SWRegister from '../components/SWRegister';

export const metadata = {
  title: 'Jom Ngaji Quran',
  description: 'Al-Quran mushaf flow with Malay translation — bookmark sync across devices',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Ngaji',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0dcaf0',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ms" dir="rtl">
      <body>
        <Providers>{children}</Providers>
        <SWRegister />
      </body>
    </html>
  );
}
