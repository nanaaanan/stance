'use client'

import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { loadKakaoMaps } from '@/lib/kakao-map'

// 단지 앞 거리의 모습. 누를 때 지도 SDK를 불러와 그 자리에서 보여 줌
//   - 사진을 받아 저장하지 않음. 지도 회사의 뷰어를 그대로 띄우는 것만 허용됨
//   - 좌표에서 가까운 촬영 지점을 찾는 것이라 단지 정문이 아닐 수 있음
const SEARCH_RADIUS_M = 150

export function StreetView({ lat, lon }: { lat: number; lon: number }) {
  const container = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<
    'closed' | 'loading' | 'open' | 'none' | 'failed'
  >('closed')

  function open() {
    const element = container.current
    if (!element) return
    setStatus('loading')
    loadKakaoMaps()
      .then((maps) => {
        const position = new maps.LatLng(lat, lon)
        new maps.RoadviewClient().getNearestPanoId(
          position,
          SEARCH_RADIUS_M,
          (panoId) => {
            if (panoId === null) {
              setStatus('none')
              return
            }
            new maps.Roadview(element).setPanoId(panoId, position)
            setStatus('open')
          },
        )
      })
      .catch(() => setStatus('failed'))
  }

  return (
    <section
      aria-label="단지 주변 거리 모습"
      className="flex flex-col gap-3 rounded-3xl bg-card p-5 md:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-bold">주변 거리 모습</h2>
          <p className="text-sm text-muted-foreground">
            단지 위치에서 가까운 촬영 지점입니다. 촬영 시점은 지금과 다를 수
            있습니다.
          </p>
        </div>
        {status === 'closed' || status === 'loading' ? (
          <Button
            variant="outline"
            disabled={status === 'loading'}
            onClick={open}
          >
            {status === 'loading' ? '불러오는 중' : '거리 모습 보기'}
          </Button>
        ) : null}
      </div>
      <div
        ref={container}
        className={
          status === 'open'
            ? 'aspect-video w-full overflow-hidden rounded-2xl'
            : 'hidden'
        }
      />
      {status === 'none' ? (
        <p className="text-sm">이 위치 근처에는 거리 사진이 없습니다.</p>
      ) : null}
      {status === 'failed' ? (
        <p role="alert" className="text-sm">
          거리 모습을 불러오지 못했습니다. 잠시 뒤 다시 눌러 주세요.
        </p>
      ) : null}
    </section>
  )
}
