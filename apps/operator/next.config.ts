import type { NextConfig } from 'next';

const api = process.env.NEXT_PUBLIC_JOD_API ?? 'http://localhost:3000/v1';

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Content-Security-Policy', value: `default-src 'self'; connect-src 'self' ${new URL(api).origin}; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}; frame-ancestors 'none'` },
        ],
      },
    ];
  },
};

export default config;
