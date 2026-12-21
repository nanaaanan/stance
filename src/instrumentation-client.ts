import * as Sentry from '@sentry/nextjs'
import { errorReportOptions } from '@/lib/error-report-options'

Sentry.init({
  ...errorReportOptions,
  // 방문 통계를 보내지 않음
  //   - 보내는 것은 오류뿐
  integrations: (defaults) =>
    defaults.filter((integration) => integration.name !== 'BrowserSession'),
})
