import './globals.css';
import Providers from '../components/Providers';
import SWRegister from '../components/SWRegister';

export const metadata = {
  title: 'Jom Ngaji Quran',
  description: 'Mushaf Al-Quran dengan terjemahan Melayu — penyegerakan penanda merentas peranti',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Ngaji',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/192.png', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png ',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0dcaf0',
};

// apply saved theme before first paint — no white flash when Gelap/Warisan is set
const THEME_INIT = `(function(){try{var t=localStorage.getItem('tema');if(t!=='gelap'&&t!=='warisan')t='cerah';document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

export default function RootLayout({ children }) {
  return (
    <html lang="ms" dir="rtl">
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body>
        <Providers>{children}</Providers>
        <SWRegister />
      </body>
    </html>
  );
}
