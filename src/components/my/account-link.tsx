'use client'

import Script from 'next/script'
import { useEffect, useRef, useState } from 'react'
import { clearDraft } from '@/components/onboarding/draft-storage'
import { Button } from '@/components/ui/button'
import { countOwnItems, type OwnCounts } from '@/lib/data/account-counts'
import {
  afterLinkAttempt,
  hashNonce,
  newNonce,
} from '@/lib/domain/account-link'
import { announceAccountChange } from '@/lib/supabase/account-change'
import {
  ensureAnonymousSession,
  signOutHere,
} from '@/lib/supabase/anonymous-session'
import { supabase } from '@/lib/supabase/client'

// 비어 있으면 구글 버튼 없이 익명 세션으로만 동작
const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || undefined

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: {
            client_id: string
            nonce: string
            callback: (response: { credential?: string }) => void
          }): void
          renderButton(
            parent: HTMLElement,
            options: Record<string, string | number>,
          ): void
        }
      }
    }
  }
}

type Account = { kind: 'anonymous' } | { kind: 'google'; email: string | null }

// 구글이 준 ID 토큰과 그 토큰에 묶인 nonce 원문
type Credential = { token: string; nonce: string }

// 이 브라우저의 세션이 익명인지 구글 계정인지
//   - 세션이 없거나 읽지 못하면 null
//   - 화면에 보일 말을 고르는 데만 씀
//     - 접근 권한은 서버가 토큰으로 따로 확인
async function readAccount(): Promise<Account | null> {
  if (!(await ensureAnonymousSession())) return null
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) return null
  return user.is_anonymous
    ? { kind: 'anonymous' }
    : { kind: 'google', email: user.email ?? null }
}

// 익명으로 쓰던 기록을 구글 계정에 잇는 구역
//   - 구글 화면은 한번만 거침
//     - 구글이 준 ID 토큰으로 먼저 잇기를 시도
//     - 그 계정이 이미 쓰인 계정이면 같은 토큰으로 그 계정에 로그인
//     - 리디렉트 방식은 이미 쓰인 계정일 때 구글에 한번 더 다녀와야 함
//   - 계정 상태는 브라우저에서 읽음
//     - 첫 방문의 첫 요청에는 세션 쿠키가 없어 서버는 누구인지 모름
export function AccountLink() {
  const [account, setAccount] = useState<Account | null>(null)
  const [scriptReady, setScriptReady] = useState(false)
  const [status, setStatus] = useState<
    'idle' | 'working' | 'linked' | 'failed'
  >('idle')
  // 갈아탈지 묻는 동안 들고 있는 토큰과 그때 다시 센 수
  const [pending, setPending] = useState<{
    credential: Credential
    counts: OwnCounts | null
  } | null>(null)
  const [scriptFailed, setScriptFailed] = useState(false)
  // 잇기나 로그인이 진행 중인지
  //   - state는 다음 렌더에야 바뀌어 연달아 온 호출을 막지 못함
  //   - 겹치면 늦게 끝난 응답이 이미 바뀐 세션을 덮음
  const busy = useRef(false)
  // 구글 버튼을 새 nonce로 다시 그리게 하는 값
  const [round, setRound] = useState(0)
  const section = useRef<HTMLElement>(null)
  const buttonSlot = useRef<HTMLDivElement>(null)
  const onCredential = useRef<(credential: Credential) => void>(() => {})

  useEffect(() => {
    let left = false
    void readAccount().then((result) => {
      if (!left) setAccount(result)
    })
    return () => {
      left = true
    }
  }, [])

  // 그 구글 계정의 사용자로 갈아탐
  //   - 온보딩 보존값은 로그인이 된 뒤 화면을 다시 읽기 직전에 지움
  //     - 남겨 두면 관점 맞춤이 앞 사용자의 답을 새 계정에 올림
  //   - 열려 있는 다른 탭도 새로 읽게 함
  async function switchTo(credential: Credential) {
    setStatus('working')
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: credential.token,
      nonce: credential.nonce,
    })
    if (error) {
      console.error('구글 계정 로그인 실패:', error.code)
      setPending(null)
      setStatus('failed')
      return
    }
    clearDraft()
    announceAccountChange()
    window.location.reload()
  }

  async function link(credential: Credential) {
    setStatus('working')
    const { data, error } = await supabase.auth.linkIdentity({
      provider: 'google',
      token: credential.token,
      nonce: credential.nonce,
    })
    // 수는 지금 다시 셈
    //   - 서버가 넘긴 수는 이 화면을 그릴 때의 값
    //   - 그 뒤 다른 탭에서 저장했으면 묻지 않고 두고 가게 됨
    const counts = error ? await countOwnItems(supabase) : null
    const outcome = afterLinkAttempt(
      error ? (error.code ?? '') : null,
      counts?.savedCount ?? null,
      counts?.visitCount ?? null,
    )
    if (outcome === 'linked') {
      setAccount({ kind: 'google', email: data.user?.email ?? null })
      setStatus('linked')
    } else if (outcome === 'switch') {
      await switchTo(credential)
    } else if (outcome === 'confirm') {
      setPending({ credential, counts })
      setStatus('idle')
    } else {
      console.error('구글 계정 연결 실패:', error?.code)
      setStatus('failed')
    }
    // 다음 시도는 새 nonce로
    setRound((value) => value + 1)
  }

  async function once(work: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    try {
      await work()
    } finally {
      busy.current = false
    }
  }

  useEffect(() => {
    onCredential.current = (credential) => void once(() => link(credential))
  })

  const showButton =
    account?.kind === 'anonymous' && pending === null && CLIENT_ID !== undefined
  useEffect(() => {
    const slot = buttonSlot.current
    if (!showButton || !scriptReady || !slot || !window.google) return
    let left = false
    const nonce = newNonce()
    void hashNonce(nonce).then((hashed) => {
      if (left || !window.google || CLIENT_ID === undefined) return
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        nonce: hashed,
        callback: (response) => {
          // 정리된 뒤에 늦게 온 응답은 버림
          if (left) return
          if (response.credential) {
            onCredential.current({ token: response.credential, nonce })
          }
        },
      })
      window.google.accounts.id.renderButton(slot, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        locale: 'ko',
        width: 260,
      })
    })
    return () => {
      left = true
    }
  }, [showButton, scriptReady, round])

  async function signOut() {
    setStatus('working')
    clearDraft()
    const gone = await signOutHere().catch(() => false)
    if (!gone) {
      setStatus('failed')
      return
    }
    announceAccountChange()
    // 문서를 통째로 다시 읽음
    //   - 화면만 바꾸는 이동은 루트 레이아웃을 다시 띄우지 않아 새 익명 세션이 발급되지 않음
    window.location.assign(window.location.origin)
  }

  function cancel() {
    setPending(null)
    // 누른 버튼이 사라지므로 초점을 구역으로 옮김
    section.current?.focus()
  }

  if (account === null) return null
  if (account.kind === 'anonymous' && CLIENT_ID === undefined) return null

  const frame =
    'flex flex-col gap-3 rounded-3xl bg-card p-5 text-sm outline-none md:px-7'

  if (account.kind === 'google') {
    return (
      <section
        ref={section}
        tabIndex={-1}
        aria-labelledby="my-account"
        className={frame}
      >
        <h2 id="my-account" className="sr-only">
          계정
        </h2>
        <p aria-live="polite" className="empty:-mb-3">
          {status === 'linked'
            ? '연결했습니다. 저장과 기록은 그대로입니다.'
            : null}
          {status === 'failed'
            ? '로그아웃하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
            : null}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 font-medium break-all">
            {account.email === null
              ? '구글 계정에 연결돼 있습니다.'
              : `${account.email} 계정에 연결돼 있습니다.`}
          </p>
          <Button
            variant="outline"
            disabled={status === 'working'}
            onClick={signOut}
          >
            로그아웃
          </Button>
        </div>
      </section>
    )
  }

  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-labelledby="my-account"
      className={frame}
    >
      <h2 id="my-account" className="sr-only">
        계정
      </h2>
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
        onError={() => setScriptFailed(true)}
      />
      {pending !== null ? (
        <>
          <p role="alert">
            이 구글 계정으로 쓰던 기록이 있습니다. 그 기록을 열면{' '}
            {pending.counts === null
              ? '이 기기에서 적은 저장과 임장 기록은 옮겨지지 않습니다.'
              : `이 기기에서 적은 저장 ${pending.counts.savedCount}곳과 임장 기록 ${pending.counts.visitCount}건은 옮겨지지 않습니다.`}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={status === 'working'}
              onClick={() => once(() => switchTo(pending.credential))}
            >
              그 기록 열기
            </Button>
            <Button
              variant="outline"
              disabled={status === 'working'}
              onClick={cancel}
            >
              취소
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
          <div className="flex flex-col gap-1">
            <p className="text-base font-semibold text-balance">
              구글 계정에 연결하면 기기를 바꿔도 저장과 기록을 이어 씁니다.
            </p>
            <p aria-live="polite" className="text-sub-foreground empty:hidden">
              {status === 'working' ? '연결하는 중입니다.' : null}
              {status === 'failed'
                ? '연결하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
                : null}
              {scriptFailed
                ? '구글 버튼을 불러오지 못했습니다. 광고 차단을 끄고 새로 고쳐 주세요.'
                : null}
            </p>
          </div>
          <div ref={buttonSlot} className="min-h-10 shrink-0" />
        </div>
      )}
    </section>
  )
}
