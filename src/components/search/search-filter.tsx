'use client'

import { useRouter } from 'next/navigation'
import {
  useEffect,
  useEffectEvent,
  useOptimistic,
  useState,
  useTransition,
} from 'react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import type { District } from '@/lib/config'
import { listHref } from '@/lib/domain/search-list'
import { sameFilters, type SearchFilters } from '@/lib/domain/search-query'
import { BAND_NAMES } from './band-names'
import { FilterFields } from './filter-fields'

const NO_FILTER: SearchFilters = { sggCd: null, areaBand: null }

// Tailwind의 md와 같은 값
const PC_WIDTH = '(min-width: 48rem)'

function describe(filters: SearchFilters, districts: District[]): string {
  const parts = [
    districts.find((district) => district.code === filters.sggCd)?.name,
    filters.areaBand === null ? undefined : BAND_NAMES[filters.areaBand],
  ].filter((part) => part !== undefined)
  return parts.length === 0 ? '서울 전체' : parts.join(', ')
}

// 필터의 값은 주소가 가짐
//   - filters는 서버가 주소에서 읽어 내려준 값
//   - 이 컴포넌트는 주소를 바꾸는 일만 함
export function SearchFilter({
  districts,
  filters,
  showOver,
}: {
  districts: District[]
  filters: SearchFilters
  showOver: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  // 목록이 오기 전에도 고른 값이 입력에 보이게 함
  const [shown, setShown] = useOptimistic(filters)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(filters)

  // 서버가 내려준 filters가 아닌 shown과 비교할 것
  //   - 이동이 끝나기 전에는 filters가 아직 옛 값
  //   - filters와 비교하면 이동 중에 원래 값으로 되돌린 선택이 버려짐
  function apply(next: SearchFilters) {
    if (sameFilters(next, shown)) return
    startTransition(() => {
      setShown(next)
      // 필터가 바뀌면 쪽 번호는 뜻을 잃어 첫 쪽으로 보냄
      router.push(listHref(next, { showOver, page: 1 }), { scroll: false })
    })
  }

  // 시트 안에서 바꾼 값은 닫힐 때 한번만 반영
  //   - 값을 바꿀 때마다 조회하면 가려진 목록을 여러 번 다시 읽음
  //   - 닫는 길(버튼, 바깥 누르기, Esc)이 모두 이 함수를 지남
  function changeOpen(next: boolean) {
    if (next === open) return
    setOpen(next)
    if (next) setDraft(shown)
    else apply(draft)
  }

  // 시트를 연 채 PC 폭이 되면 시트 내용은 숨고 화면 잠금만 남음
  const closeOnWide = useEffectEvent(() => changeOpen(false))
  useEffect(() => {
    if (!open) return
    const wide = window.matchMedia(PC_WIDTH)
    const onChange = () => {
      if (wide.matches) closeOnWide()
    }
    wide.addEventListener('change', onChange)
    return () => wide.removeEventListener('change', onChange)
  }, [open])

  return (
    <div className="flex flex-col gap-2">
      <aside
        aria-labelledby="filter-title"
        className="hidden md:sticky md:top-6 md:flex md:flex-col md:gap-4 md:self-start"
      >
        <h2 id="filter-title" className="text-lg font-semibold">
          필터
        </h2>
        <FilterFields districts={districts} value={shown} onChange={apply} />
      </aside>

      <div className="flex items-center justify-between gap-3 md:hidden">
        <p className="text-sm">{describe(shown, districts)}</p>
        <Button variant="outline" size="lg" onClick={() => changeOpen(true)}>
          필터
        </Button>
      </div>

      <Sheet open={open} onOpenChange={changeOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="max-h-[85dvh] overflow-y-auto md:hidden"
        >
          <SheetHeader>
            <SheetTitle>필터</SheetTitle>
            <SheetDescription>닫으면 목록에 반영됩니다.</SheetDescription>
          </SheetHeader>
          <div className="px-4">
            <FilterFields
              districts={districts}
              value={draft}
              onChange={setDraft}
            />
          </div>
          <SheetFooter className="flex-row">
            <Button
              variant="outline"
              size="lg"
              className="flex-1"
              onClick={() => setDraft(NO_FILTER)}
            >
              초기화
            </Button>
            <SheetClose render={<Button size="lg" className="flex-1" />}>
              결과 보기
            </SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <p role="status" className="min-h-5 text-xs text-muted-foreground">
        {isPending ? '목록을 불러오는 중입니다' : null}
      </p>
    </div>
  )
}
