'use client'

import { useEffect, useRef, useState } from 'react'
import { loadKakaoMaps, type CustomOverlay } from '@/lib/kakao-map'

export type MapPoint = {
  key: string
  name: string
  lat: number
  lon: number
  href: string
  // 가격 글자. 가격이 없으면 null
  price: string | null
  // 예산 안에 드는 거래가 있으면 true, 예산이 없으면 null
  within: boolean | null
}

// 서울시청. 점이 하나도 없을 때의 중심
const FALLBACK_CENTER = { lat: 37.5665, lon: 126.978 }

// 검색 목록의 단지를 지도에 올림
//   - 지도에 보이는 것은 지금 목록 쪽에 있는 단지뿐. 목록과 지도가 같은 것을 말해야 함
//   - 표시는 예산 안과 밖 두 가지 색. 지역 평균 같은 집계는 올리지 않음
export function ComplexMap({
  points,
}: {
  points: MapPoint[]
  // 좌표가 없어 지도에 못 올린 단지 수
}) {
  const container = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading',
  )

  useEffect(() => {
    const element = container.current
    if (!element) return
    let cancelled = false
    const overlays: CustomOverlay[] = []
    let observer: ResizeObserver | null = null
    loadKakaoMaps()
      .then((maps) => {
        if (cancelled) return
        const map = new maps.Map(element, {
          center: new maps.LatLng(FALLBACK_CENTER.lat, FALLBACK_CENTER.lon),
          level: 8,
        })
        const bounds = new maps.LatLngBounds()
        for (const point of points) {
          const position = new maps.LatLng(point.lat, point.lon)
          bounds.extend(position)
          const link = document.createElement('a')
          link.href = point.href
          link.className = 'map-pin'
          link.dataset.within = String(point.within)
          // 가격이 있으면 이름은 올리거나 초점을 줄 때만 보임
          //   - 이름까지 늘 보이면 가까운 단지끼리 표시가 겹쳐 읽을 수 없음
          link.setAttribute(
            'aria-label',
            point.price === null
              ? point.name
              : `${point.name} ${point.price}원부터`,
          )
          const name = document.createElement('span')
          if (point.price !== null) name.className = 'map-pin-name'
          name.textContent = point.name
          link.append(name)
          if (point.price !== null) {
            const price = document.createElement('span')
            price.textContent = point.price
            link.append(price)
          }
          overlays.push(
            new maps.CustomOverlay({
              map,
              position,
              content: link,
              yAnchor: 1.15,
              clickable: true,
              zIndex: point.within ? 2 : 1,
            }),
          )
        }
        const fit = () => {
          if (points.length === 1) {
            map.setCenter(new maps.LatLng(points[0].lat, points[0].lon))
            map.setLevel(4)
          } else if (points.length > 1) {
            map.setBounds(bounds, 48)
          }
        }
        fit()
        // 목록을 접거나 펴면 지도 크기가 바뀜
        observer = new ResizeObserver(() => {
          map.relayout()
          fit()
        })
        observer.observe(element)
        setStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setStatus('failed')
      })
    return () => {
      cancelled = true
      observer?.disconnect()
      for (const overlay of overlays) overlay.setMap(null)
      element.replaceChildren()
    }
  }, [points])

  return (
    <div className="relative size-full overflow-hidden bg-card">
      <div ref={container} className="size-full" />
      {status === 'ready' ? null : (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground">
          {status === 'loading'
            ? '지도를 불러오는 중입니다.'
            : '지도를 불러오지 못했습니다. 목록은 그대로 볼 수 있습니다.'}
        </p>
      )}
    </div>
  )
}
