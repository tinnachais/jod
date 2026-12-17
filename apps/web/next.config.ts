import type { NextConfig } from 'next';

const api = process.env.NEXT_PUBLIC_JOD_API ?? 'http://localhost:3000/v1';
const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const tileHost = new URL(tileUrl.replace(/\{[a-z]+\}/g, '0')).host;
const tileOrigin = `https://${tileUrl.includes('{s}.') ? tileHost.replace(/^0\./, '*.') : tileHost}`;

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=()' },
          { key: 'Content-Security-Policy', value: `default-src 'self'; connect-src 'self' ${new URL(api).origin}; img-src 'self' data: ${tileOrigin}; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}; frame-ancestors 'none'` },
        ],
      },
    ];
  },
};

export default config;
