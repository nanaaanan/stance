import Link from 'next/link'

const NAV_ITEMS = [
  { href: '/search', label: '검색', ready: true },
  { href: '/my', label: '저장한 단지', ready: false },
] as const

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4">
        <Link href="/" className="tap-area text-base font-semibold">
          stance
        </Link>
        <nav aria-label="주요 메뉴">
          <ul className="flex items-center gap-4 text-sm">
            {NAV_ITEMS.map((item) => (
              <li key={item.href}>
                {/* 화면이 아직 없는 주소는 prefetch 끔
                    - 켜 두면 운영 환경에서 404가 되는 미리 불러오기 요청 발생
                    - 화면을 추가하는 작업에서 ready를 true로 바꿀 것 */}
                <Link
                  href={item.href}
                  prefetch={item.ready ? undefined : false}
                  className="tap-area text-muted-foreground hover:text-foreground"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  )
}
