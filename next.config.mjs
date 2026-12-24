/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'stellar.expert' },
    ],
  },
}

// Config load only needs the framework. Env validation runs in `prebuild`
// (scripts/validate-env.mjs), and the bundle analyzer is imported only when
// ANALYZE=true, so a production install without dev tooling can still build.
export default async function config() {
  if (process.env.ANALYZE !== 'true') return nextConfig
  const { default: bundleAnalyzer } = await import('@next/bundle-analyzer')
  return bundleAnalyzer({ enabled: true })(nextConfig)
}
