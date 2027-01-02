/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins : ['ngaji-quran.alwadykitchen.biz'],
  reactStrictMode: true,
  poweredByHeader: false,
  // data files are ~2.8MB JSON; serve them as static assets under /public
  async headers() {
    return [
      {
        source: '/manifest.json', // or '/manifest.webmanifest'
        headers: [
          { key: 'Access-Control-Allow-Origin', value: 'https://pwabuilder.com' },
          { key: 'Access-Control-Allow-Credentials', value: 'true' },
        ],
      },
    ];
  },
};

export default nextConfig;
