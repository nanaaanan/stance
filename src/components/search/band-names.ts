import type { AreaBand } from '@/lib/domain/search-query'

export const BAND_NAMES: Record<AreaBand, string> = {
  upTo60: '전용 60㎡ 이하',
  upTo85: '전용 60㎡ 초과 85㎡ 이하',
  upTo102: '전용 85㎡ 초과 102㎡ 이하',
  over102: '전용 102㎡ 초과',
}
