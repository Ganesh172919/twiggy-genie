import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // The microphone is used by the optional voice-ordering button on /chat.
  { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Pin the workspace root to this folder (a stray lockfile higher up would otherwise win).
  turbopack: { root: process.cwd() },
  // PGlite ships a WASM build of Postgres that must be loaded from node_modules at runtime
  // (it is only used for local development and tests; production uses DATABASE_URL).
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
