'use client'

import { cn } from 'cn'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'

// 장식용 3D 그림
//   - 그리는 코드는 화면에 들어온 뒤에 따로 내려받음. 첫 화면의 글자가 먼저 보임
//   - 그 전까지, 그리고 WebGL을 못 쓰는 기기에서는 미리 구워 둔 그림이 보임
//   - 움직임 줄이기 설정이면 한 장만 그리고 멈춤
export function HeroObject({ className }: { className?: string }) {
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const frameElement = frame.current
    const canvasElement = canvas.current
    if (!frameElement || !canvasElement) return

    let cancelled = false
    let dispose: (() => void) | undefined
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      import('./hero-scene')
        .then(({ mountHeroScene }) => {
          if (cancelled) return
          dispose = mountHeroScene(canvasElement, { still })
          setReady(true)
        })
        .catch(() => {
          // WebGL 생성 실패. 구워 둔 그림이 그대로 남음
        })
    })
    observer.observe(frameElement)

    return () => {
      cancelled = true
      observer.disconnect()
      dispose?.()
    }
  }, [])

  return (
    <div
      ref={frame}
      aria-hidden
      className={cn('relative aspect-square select-none', className)}
    >
      <div className="absolute inset-[14%] rounded-full bg-[radial-gradient(circle_at_35%_30%,var(--teal-50),transparent_70%)]" />
      <Image
        src="/graphic/hero-block.webp"
        alt=""
        width={640}
        height={640}
        priority
        className={cn(
          'absolute inset-0 size-full transition-opacity duration-300',
          ready ? 'opacity-0' : 'opacity-100',
        )}
      />
      <canvas
        ref={canvas}
        className={cn(
          'absolute inset-0 size-full touch-pan-y transition-opacity duration-500',
          ready ? 'opacity-100' : 'opacity-0',
        )}
      />
    </div>
  )
}
