import { config, districts } from '@/lib/config'
import { loadDistrictFloors } from '@/lib/data/search-list'

const SGG_CDS = districts.map((district) => district.code)

// 구마다의 최저가
//   - 누구에게나 같은 공개 값이라 중간 캐시에 두어도 됨
//   - 중간 캐시의 수명은 서버 캐시보다 짧게 둘 것
//     - 서버 캐시는 수명이 지난 값을 한번 더 내어 주고 뒤에서 갱신
//     - 수명이 같으면 그 묵은 값이 중간 캐시에서 한 주기를 더 삶
//   - 금액을 받지 않음
//     - 입력한 현금과의 비교는 브라우저가 하므로 금액이 서버로 오지 않음
export async function GET() {
  const result = await loadDistrictFloors(SGG_CDS, config.regulation.cost)
  if (!result.ok) {
    return Response.json(
      { error: 'unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  return Response.json(
    { floors: result.floors },
    { headers: { 'Cache-Control': 'public, s-maxage=300' } },
  )
}
