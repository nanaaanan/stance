// 카카오 지도 SDK를 필요할 때 한 번만 불러옴
//   - 키가 없으면 null. 지도 없이도 화면은 그대로 동작해야 함
//   - npm 패키지 없이 스크립트 태그로 읽음. SDK가 패키지로 배포되지 않음
//   - 이 앱이 쓰는 기능만 타입으로 적음

export type LatLng = { __brand: 'LatLng' }
export type KakaoMap = {
  setBounds(bounds: LatLngBounds, padding?: number): void
  setCenter(position: LatLng): void
  setLevel(level: number): void
  relayout(): void
}
export type LatLngBounds = { extend(position: LatLng): void }
export type CustomOverlay = { setMap(map: KakaoMap | null): void }
export type Roadview = { setPanoId(panoId: number, position: LatLng): void }

export type KakaoMaps = {
  load(callback: () => void): void
  LatLng: new (lat: number, lon: number) => LatLng
  LatLngBounds: new () => LatLngBounds
  Map: new (
    container: HTMLElement,
    options: { center: LatLng; level: number },
  ) => KakaoMap
  CustomOverlay: new (options: {
    map?: KakaoMap
    position: LatLng
    content: HTMLElement
    yAnchor?: number
    clickable?: boolean
    zIndex?: number
  }) => CustomOverlay
  Roadview: new (container: HTMLElement) => Roadview
  RoadviewClient: new () => {
    getNearestPanoId(
      position: LatLng,
      radius: number,
      callback: (panoId: number | null) => void,
    ): void
  }
}

declare global {
  interface Window {
    kakao?: { maps: KakaoMaps }
  }
}

export const KAKAO_MAP_KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY ?? ''

let pending: Promise<KakaoMaps> | null = null

export function loadKakaoMaps(): Promise<KakaoMaps> {
  if (KAKAO_MAP_KEY === '') return Promise.reject(new Error('no_key'))
  pending ??= new Promise<KakaoMaps>((resolve, reject) => {
    const script = document.createElement('script')
    // autoload=false: 스크립트가 document.write를 쓰지 않고 load()를 기다림
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(KAKAO_MAP_KEY)}&autoload=false`
    script.async = true
    script.onload = () => {
      const maps = window.kakao?.maps
      if (!maps) {
        reject(new Error('no_sdk'))
        return
      }
      maps.load(() => resolve(maps))
    }
    script.onerror = () => {
      // 다음 시도에서 다시 불러올 수 있게 비움
      pending = null
      script.remove()
      reject(new Error('load_failed'))
    }
    document.head.append(script)
  })
  return pending
}
