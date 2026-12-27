import type { Metadata } from 'next'
import Link from 'next/link'
import { StateMessage } from '@/components/state-message'
import { buttonVariants } from '@/components/ui/button'

export const metadata: Metadata = {
  title: '화면 없음 | stance',
}

export default function NotFound() {
  return (
    <StateMessage
      heading="h1"
      title="이 주소에는 화면이 없습니다"
      description="주소가 바뀌었거나 잘못 들어온 주소입니다."
    >
      <Link href="/" className={buttonVariants()}>
        처음으로
      </Link>
    </StateMessage>
  )
}
