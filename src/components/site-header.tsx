import Link from 'next/link'
import { Logo } from '@/components/logo'
import { NAV_ITEMS } from '@/components/nav-items'

// 폰에서는 메뉴가 아래 탭 줄로 내려가고 여기에는 로고만 남음
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-[100rem] items-center justify-between px-5 md:px-8">
        <Link href="/" className="tap-area">
          <Logo width={104} alt="stance 홈" />
        </Link>
        <nav aria-label="주요 메뉴" className="hidden md:block">
          <ul className="flex items-center gap-1 text-sm">
            {NAV_ITEMS.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="pressable inline-flex h-10 items-center rounded-xl px-3 font-medium text-sub-foreground hover:bg-muted hover:text-foreground"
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
