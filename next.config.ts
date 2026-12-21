import type { NextConfig } from 'next'
import { withSentryConfig } from '@sentry/nextjs/config'

const nextConfig: NextConfig = {/* config options here */}

const authToken = process.env.SENTRY_AUTH_TOKEN

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken,
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: {
    // 토큰이 없는 환경에서는 소스맵을 만들지도 올리지도 않음
    disable: !authToken,
    // 올린 뒤 배포물에서 지움
    //   - 남기면 원본 코드가 공개됨
    delete: true,
  },
  // 업로드가 실패해도 배포는 계속
  errorHandler: (error) => {
    console.warn('소스맵 업로드 실패:', error.name)
  },
  bundleSizeOptimizations: {
    excludeTracing: true,
    excludeDebugStatements: true,
  },
})
