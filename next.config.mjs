/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins : ['ngaji-quran.alwadykitchen.biz'],
  reactStrictMode: true,
  poweredByHeader: false,
  // data files are ~2.8MB JSON; serve them as static assets under /public
};

export default nextConfig;
