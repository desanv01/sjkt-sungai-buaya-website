import { withPayload } from '@payloadcms/next/withPayload'
import { fileURLToPath } from 'node:url'

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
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
