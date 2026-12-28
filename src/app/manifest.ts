import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'stance',
    short_name: 'stance',
    lang: 'ko',
    start_url: '/',
    scope: '/',
    // standalone 금지
    //   - 주소창과 뒤로가기가 사라지는데 화면에 뒤로가기 버튼이 없음
    display: 'browser',
    background_color: '#FFFFFF',
    theme_color: '#00ACAC',
    icons: [
      {
        src: '/brand/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/brand/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/brand/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }
}
