import { withPayload } from '@payloadcms/next/withPayload'
import { fileURLToPath } from 'node:url'

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return ['/staff/:path*', '/admin/:path*', '/api/:path*'].map(source => ({
      source,
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'Cache-Control', value: 'private, no-store' },
      ],
    }))
  },
  ...(process.env.NODE_ENV === 'development' && process.env.SCHOOL_TEACHER_PREVIEW_DEV === '1' ? {
    distDir: '.next/teacher-preview',
    devIndicators: false,
    typescript: { tsconfigPath: '.cache/teacher-preview-tsconfig.json' },
  } : {}),
  turbopack: {
    root: fileURLToPath(new URL('.', import.meta.url)),
  },
}

export default withPayload(nextConfig)
