'use client'

import { Bookmark, House, NotebookPen, Search } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { NAV_ITEMS } from '@/components/nav-items'

const ICONS = {
  '/': House,
  '/search': Search,
  '/my': Bookmark,
  '/my/visits': NotebookPen,
} as const

const TABS = [{ href: '/', label: '홈' }, ...NAV_ITEMS] as const

// 지금 화면이 속한 탭. 더 긴 주소가 먼저 맞아야 함
//   - /my/visits는 /my로도 시작함
function activeTab(pathname: string): string {
  if (pathname.startsWith('/my/visit')) return '/my/visits'
  if (pathname.startsWith('/my')) return '/my'
  if (pathname.startsWith('/search') || pathname.startsWith('/complex')) {
    return '/search'
  }
  return pathname === '/' ? '/' : ''
}

// 폰에서만 보이는 아래 탭 줄
//   - 높이를 바꾸면 globals.css의 --tab-bar-h도 같이 바꿀 것
export function TabBar() {
  const pathname = usePathname()
  const active = activeTab(pathname)
  // 질문에 답하는 흐름에서는 숨김. 아래에 붙는 다음 버튼과 자리가 겹침
  if (pathname === '/onboarding') return null
  return (
    <nav
      aria-label="주요 메뉴"
      data-tab-bar
      className="fixed inset-x-0 bottom-0 z-40 border-t border-grey-200 bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto grid h-14 max-w-md grid-cols-4">
        {TABS.map((tab) => {
          const Icon = ICONS[tab.href]
          const on = tab.href === active
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={on ? 'page' : undefined}
                className={`pressable flex h-full flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold ${on ? 'text-primary-soft-foreground' : 'text-muted-foreground'}`}
              >
                <Icon aria-hidden="true" className="size-5" />
                {tab.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
