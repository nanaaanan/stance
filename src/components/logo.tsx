import Image from 'next/image'

// 가로와 세로는 SVG 원본의 viewBox 값
//   - 화면 크기는 width 하나로만 정하고 높이는 이 비율로 계산
//   - 원본 파일을 바꾸면 이 값도 같이 바꿔야 비율이 유지됨
const VARIANTS = {
  logo: { src: '/brand/stance-logo.svg', width: 2501.81075, height: 522.9114 },
  symbol: {
    src: '/brand/stance-symbol.svg',
    width: 534.0253,
    height: 522.9114,
  },
  wordmark: {
    src: '/brand/stance-wordmark.svg',
    width: 1803.9196,
    height: 386.65,
  },
} as const

type LogoProps = {
  variant?: keyof typeof VARIANTS
  /** 화면에 그릴 너비(px) */
  width: number
  /** 옆 글자가 같은 뜻을 전하면 빈 문자열 */
  alt: string
  className?: string
}

export function Logo({ variant = 'logo', width, alt, className }: LogoProps) {
  const source = VARIANTS[variant]
  const height = Math.round((width * source.height) / source.width)

  return (
    <Image
      src={source.src}
      width={width}
      height={height}
      alt={alt}
      // 첫 화면에 보이는 자리에 쓰는 그림이라 지연 로딩 끔
      loading="eager"
      // height 속성은 정수로 반올림된 값
      //   - 실제 높이는 원본 비율을 따르도록 auto
      style={{ height: 'auto' }}
      className={className}
    />
  )
}
