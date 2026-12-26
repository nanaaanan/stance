import { z } from 'zod'
import {
  DRAFT_STORAGE_KEY,
  type OnboardingDraft,
} from '@/lib/domain/onboarding-draft'
import {
  storedFromDraft,
  storedViewpointSchema,
  type StoredViewpoint,
} from '@/lib/domain/viewpoint-sync'
import { ensureAnonymousSession } from '@/lib/supabase/anonymous-session'

// 서버에 있다고 아는 값
//   - 같은 값을 다시 올리지 않으려고 기억
//   - 서버 값을 받아 온 쪽도 noteServerViewpoint로 알릴 것
//     - 알리지 않으면 예전에 올린 값으로 되돌릴 때 올리지 않고 넘어감
let known: string | null = null

// 다른 탭이 보존값을 바꾸면 기억을 버림
//   - 그 탭이 서버 값도 바꿨을 수 있음
//   - 버리지 않으면 이 탭에서 예전 값으로 되돌릴 때 올리지 않고 넘어감
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === DRAFT_STORAGE_KEY) known = null
  })
}

// 올리는 요청은 한번에 하나
//   - 관점을 빠르게 두 번 바꾸면 요청 둘이 뒤바뀌어 닿을 수 있음
//   - 서버에는 늦게 닿은 쪽이 남음
let queue: Promise<unknown> = Promise.resolve()

export function noteServerViewpoint(viewpoint: StoredViewpoint | null): void {
  known = viewpoint === null ? null : JSON.stringify(viewpoint)
}

export type UploadResult = 'skipped' | 'ok' | 'failed'

async function send(viewpoint: StoredViewpoint): Promise<UploadResult> {
  const body = JSON.stringify(viewpoint)
  if (body === known) return 'skipped'
  try {
    if (!(await ensureAnonymousSession())) return 'failed'
    const response = await fetch('/api/viewpoint', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
    })
    if (!response.ok) return 'failed'
    known = body
    return 'ok'
  } catch {
    return 'failed'
  }
}

export function uploadViewpoint(
  draft: OnboardingDraft | null,
): Promise<UploadResult> {
  const viewpoint = storedFromDraft(draft)
  if (viewpoint === null) return Promise.resolve('skipped')
  const result = queue.then(() => send(viewpoint))
  queue = result
  return result
}

const responseSchema = z.object({ viewpoint: storedViewpointSchema.nullable() })

export type ServerViewpoint =
  { ok: true; viewpoint: StoredViewpoint | null } | { ok: false }

export async function fetchServerViewpoint(): Promise<ServerViewpoint> {
  try {
    if (!(await ensureAnonymousSession())) return { ok: false }
    const response = await fetch('/api/viewpoint', { cache: 'no-store' })
    if (!response.ok) return { ok: false }
    const parsed = responseSchema.safeParse(await response.json())
    return parsed.success
      ? { ok: true, viewpoint: parsed.data.viewpoint }
      : { ok: false }
  } catch {
    return { ok: false }
  }
}
