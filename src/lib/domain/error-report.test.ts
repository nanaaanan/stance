import type { ErrorEvent } from '@sentry/nextjs'
import { describe, expect, it } from 'vitest'
import { HIDDEN_MESSAGE, scrubEvent } from './error-report'

const SECRETS = [
  '87654',
  '4321',
  'sb-access-token',
  'eyJfake',
  '3f2b6c1e-user',
  'income=9999',
  'const income',
]

function dirtyEvent(): ErrorEvent {
  return {
    type: undefined,
    event_id: 'abc123',
    timestamp: 1700000000,
    platform: 'javascript',
    level: 'error',
    environment: 'production',
    release: 'r1',
    dist: 'd1',
    sdk: { name: 'sentry.javascript.nextjs', version: '11.28.0' },
    debug_meta: {
      images: [{ type: 'sourcemap', code_file: 'a.js', debug_id: 'dbg-1' }],
    },
    message: '연소득 87654만원',
    logentry: { message: '원리금 4321', params: [4321] },
    server_name: 'host-4321',
    transaction: '/onboarding?income=9999',
    fingerprint: ['87654'],
    modules: { next: '87654' },
    exception: {
      values: [
        {
          type: 'RangeError',
          value: '연소득이 범위를 벗어남: 87654',
          module: 'budget-87654',
          thread_id: 4321,
          mechanism: {
            type: 'onunhandledrejection',
            handled: false,
            data: { incomeManwon: '87654' },
          },
          stacktrace: {
            frames: [
              {
                filename: 'app:///_next/static/chunks/a.js',
                abs_path: 'https://stance.example/_next/static/chunks/a.js',
                function: 'calculateBudget',
                module: 'budget',
                lineno: 10,
                colno: 5,
                in_app: true,
                debug_id: 'dbg-1',
                vars: { incomeManwon: 87654 },
                context_line: 'const income = 87654',
                pre_context: ['const income = 87654'],
                post_context: ['const income = 87654'],
              },
            ],
          },
        },
      ],
    },
    request: {
      url: 'https://stance.example/onboarding?step=5&income=9999#87654',
      method: 'POST',
      data: { incomeManwon: 87654, existingDebtManwon: 4321 },
      query_string: 'income=9999',
      cookies: { 'sb-access-token': 'eyJfake' },
      headers: { cookie: 'sb-access-token=eyJfake', authorization: 'eyJfake' },
    },
    user: { id: '3f2b6c1e-user', ip_address: '87654' },
    extra: { form: { incomeManwon: 87654 } },
    tags: { income: '87654' },
    breadcrumbs: [{ category: 'console', message: '연소득 87654' }],
    contexts: {
      browser: { name: 'Chrome', version: '140' },
      os: { name: 'macOS' },
      runtime: { name: 'node', version: 'v24' },
      state: { state: { type: 'form', value: { incomeManwon: 87654 } } },
      response: { headers: { 'set-cookie': 'sb-access-token=eyJfake' } },
    },
  }
}

describe('scrubEvent', () => {
  it('금액, 토큰, 사용자 id가 든 값이 하나도 남지 않는다', () => {
    const sent = JSON.stringify(scrubEvent(dirtyEvent()))

    for (const secret of SECRETS) {
      expect(sent).not.toContain(secret)
    }
  })

  it('옮겨 적기로 한 칸만 남는다', () => {
    expect(scrubEvent(dirtyEvent())).toEqual({
      type: undefined,
      event_id: 'abc123',
      timestamp: 1700000000,
      platform: 'javascript',
      level: 'error',
      environment: 'production',
      release: 'r1',
      dist: 'd1',
      sdk: { name: 'sentry.javascript.nextjs', version: '11.28.0' },
      debug_meta: {
        images: [{ type: 'sourcemap', code_file: 'a.js', debug_id: 'dbg-1' }],
      },
      exception: {
        values: [
          {
            type: 'RangeError',
            value: HIDDEN_MESSAGE,
            mechanism: { type: 'onunhandledrejection', handled: false },
            stacktrace: {
              frames: [
                {
                  filename: 'app:///_next/static/chunks/a.js',
                  abs_path: 'https://stance.example/_next/static/chunks/a.js',
                  function: 'calculateBudget',
                  module: 'budget',
                  lineno: 10,
                  colno: 5,
                  in_app: true,
                  debug_id: 'dbg-1',
                },
              ],
            },
          },
        ],
      },
      request: { url: 'https://stance.example/onboarding' },
      contexts: {
        browser: { name: 'Chrome', version: '140' },
        os: { name: 'macOS' },
        runtime: { name: 'node', version: 'v24' },
      },
    })
  })

  it('오류 메시지는 내용과 상관없이 고정 문구로 바뀐다', () => {
    const event = dirtyEvent()
    event.exception = {
      values: [{ type: 'Error', value: '안전해 보이는 문장' }],
    }

    expect(scrubEvent(event).exception?.values?.[0]).toEqual({
      type: 'Error',
      value: '[가림]',
      mechanism: undefined,
      stacktrace: undefined,
    })
  })

  it.each([
    ['쿼리만', 'https://a.example/p?x=1', 'https://a.example/p'],
    ['해시만', 'https://a.example/p#x', 'https://a.example/p'],
    ['둘 다 없음', 'https://a.example/p', 'https://a.example/p'],
  ])('주소에서 쿼리와 해시를 뗀다: %s', (_name, url, expected) => {
    const event = dirtyEvent()
    event.request = { url }

    expect(scrubEvent(event).request).toEqual({ url: expected })
  })

  it.each([
    [
      '숫자 id',
      'https://a.example/complex/12345',
      'https://a.example/complex/:id',
    ],
    [
      'uuid',
      'https://a.example/my/visit/3F2B6C1E-0000-4000-8000-123456789abc?x=1',
      'https://a.example/my/visit/:id',
    ],
    [
      '글자가 섞인 조각',
      'https://a.example/v2/onboarding',
      'https://a.example/v2/onboarding',
    ],
    [
      'uuid 뒤에 글자가 더 있음',
      'https://a.example/3f2b6c1e-0000-4000-8000-123456789abcz',
      'https://a.example/3f2b6c1e-0000-4000-8000-123456789abcz',
    ],
    [
      'uuid 앞에 글자가 더 있음',
      'https://a.example/z3f2b6c1e-0000-4000-8000-123456789abc',
      'https://a.example/z3f2b6c1e-0000-4000-8000-123456789abc',
    ],
  ])('경로의 id 조각을 바꾼다: %s', (_name, url, expected) => {
    const event = dirtyEvent()
    event.request = { url }

    expect(scrubEvent(event).request).toEqual({ url: expected })
  })

  it.each([
    ['TypeError', 'TypeError'],
    ['UnhandledRejection', 'UnhandledRejection'],
    ['Custom_Error2', 'Custom_Error2'],
    ['A', 'A'],
    ['a'.repeat(60), 'a'.repeat(60)],
    ['a'.repeat(61), 'Error'],
    ['user 3f2b6c1e', 'Error'],
    ['87654', 'Error'],
    ['_Private', 'Error'],
    ['Error: 87654', 'Error'],
    ['', 'Error'],
  ])(
    '오류 이름이 식별자 모양이 아니면 Error로 바꾼다: %s',
    (type, expected) => {
      const event = dirtyEvent()
      event.exception = { values: [{ type }] }

      expect(scrubEvent(event).exception?.values?.[0].type).toBe(expected)
    },
  )

  it('스택의 파일 주소에서 쿼리를 뗀다', () => {
    const event = dirtyEvent()
    event.exception = {
      values: [
        {
          stacktrace: {
            frames: [
              {
                filename: 'a.js?t=eyJfake',
                abs_path: 'https://a.example/a.js#87654',
              },
              {},
            ],
          },
        },
      ],
    }

    expect(scrubEvent(event).exception?.values?.[0].stacktrace?.frames).toEqual(
      [
        expect.objectContaining({
          filename: 'a.js',
          abs_path: 'https://a.example/a.js',
        }),
        expect.objectContaining({ filename: undefined, abs_path: undefined }),
      ],
    )
  })

  it('비어 있는 칸이 있어도 던지지 않는다', () => {
    expect(scrubEvent({ type: undefined })).toEqual({
      type: undefined,
      contexts: { browser: undefined, os: undefined, runtime: undefined },
    })
    expect(
      scrubEvent({
        type: undefined,
        exception: {},
        request: { method: 'GET' },
        contexts: {},
      }),
    ).toEqual({
      type: undefined,
      exception: { values: undefined },
      contexts: { browser: undefined, os: undefined, runtime: undefined },
    })
    expect(
      scrubEvent({
        type: undefined,
        exception: { values: [{ stacktrace: {} }] },
      }).exception?.values?.[0].stacktrace,
    ).toEqual({ frames: undefined })
  })
})
