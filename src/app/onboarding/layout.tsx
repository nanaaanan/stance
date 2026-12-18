import { OnboardingFormProvider } from '@/components/onboarding/onboarding-form-provider'

// 폼 상태를 페이지가 아닌 레이아웃에 둠
//   - 레이아웃은 온보딩 안에서 주소가 바뀌어도 다시 만들어지지 않음
//   - 온보딩 밖으로 나갔다 오거나 새로고침하면 답은 초기화
export default function OnboardingLayout({
  children,
}: LayoutProps<'/onboarding'>) {
  return <OnboardingFormProvider>{children}</OnboardingFormProvider>
}
