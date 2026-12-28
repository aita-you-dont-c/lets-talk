import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // One page serves every screen's address. A missing file or route still gets a 404.
  rewrites: async () => ({
    beforeFiles: [],
    afterFiles: [{ source: '/:path((?!api/|_next/)[^.]*)', destination: '/' }],
    fallback: [],
  }),
};

export default nextConfig;
