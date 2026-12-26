'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { readDraft, writeDraft } from '@/components/onboarding/draft-storage'
import {
  DRAFT_CHANGE_EVENT,
  readDraftRaw,
} from '@/components/search/use-viewpoint'
import { reconcileViewpoint } from '@/lib/domain/viewpoint-sync'
import {
  fetchServerViewpoint,
  noteServerViewpoint,
  uploadViewpoint,
} from './viewpoint-upload'

// 화면을 새로 연 뒤 한번만 맞춤
//   - 개발 모드의 StrictMode는 effect를 두 번 실행
//   - 실패하면 다음 화면에서 다시 시도
let started = false

// 브라우저의 관점과 서버의 관점을 맞춤
//   - 온보딩 화면에는 두지 말 것
//     - 답하는 도중에 서버 값이 보존값을 덮어씀
export function ViewpointSync({
  refreshOnUpload = false,
}: {
  // 서버가 그린 화면이 관점을 쓰면 true
  //   - 올린 뒤 화면을 다시 받아 옴
  refreshOnUpload?: boolean
}) {
  const router = useRouter()
  useEffect(() => {
    if (started) return
    started = true
    let left = false
    let settled = false
    // 읽는 동안 사용자가 바꾼 값을 늦게 온 서버 값으로 덮지 않음
    //   - 보존값이 그대로이고 이 화면에 머물러 있을 때만 맞춤
    //   - 맞추지 않았으면 다음 화면에서 다시 시도
    const before = readDraftRaw()
    void (async () => {
      const server = await fetchServerViewpoint()
      if (left) return
      if (!server.ok || readDraftRaw() !== before) {
        started = false
        return
      }
      settled = true
      noteServerViewpoint(server.viewpoint)
      const action = reconcileViewpoint(readDraft(), server.viewpoint)
      if (action.kind === 'adopt') {
        writeDraft(action.draft)
        window.dispatchEvent(new Event(DRAFT_CHANGE_EVENT))
      } else if (action.kind === 'upload') {
        const result = await uploadViewpoint(readDraft())
        if (result === 'failed') started = false
        else if (refreshOnUpload && !left) router.refresh()
      }
    })()
    return () => {
      left = true
      // 끝나기 전에 화면을 떠났으면 다음 실행이 처음부터 다시 맞춤
      //   - StrictMode의 두 번째 실행도 이 길을 탐
      if (!settled) started = false
    }
  }, [router, refreshOnUpload])

  return null
}
