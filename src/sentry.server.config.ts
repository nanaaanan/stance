import * as Sentry from '@sentry/nextjs'
import { errorReportOptions } from '@/lib/error-report-options'

Sentry.init({
  ...errorReportOptions,
  // 요청 수 통계를 보내지 않음
  //   - 보내는 것은 오류뿐
  // disableIncomingRequestSpans는 SDK가 Next용으로 넣는 기본값
  //   - 통합을 바꿔 끼우면 사라지므로 다시 적음
  integrations: [
    Sentry.httpIntegration({
      sessions: false,
      disableIncomingRequestSpans: true,
    }),
  ],
})
