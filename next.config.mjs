/** @type {import('next').NextConfig} */
const nextConfig = {
  // The Team menu item is /crm/staff. /crm/team was never a page, but it is an
  // address people guess and old links use, so it goes to the right place
  // instead of a 404 (including any sub-path, e.g. /crm/team/<id>).
  async redirects() {
    return [
      { source: '/crm/team', destination: '/crm/staff', permanent: false },
      { source: '/crm/team/:path*', destination: '/crm/staff/:path*', permanent: false },
    ];
  },
  // The daily production email's template lives in docs/ so the Python preview
  // renderer and the app read ONE file. Serverless bundling only traces code
  // imports, so the template has to be force-included or it is simply missing
  // at runtime on Vercel.
  outputFileTracingIncludes: {
    '/api/cron/daily-production-report': ['./docs/daily-production-email/template.html'],
  },
  images: {
    // Headshots/logos can be hosted anywhere (Supabase Storage, a CDN, a URL the
    // team pastes in), so allow any https image host for next/image.
    remotePatterns: [{ protocol: 'https', hostname: '**' }],
  },
};

export default nextConfig;
