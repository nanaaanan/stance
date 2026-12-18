import { OnboardingFormProvider } from '@/components/onboarding/onboarding-form-provider'

// 폼 상태를 페이지가 아닌 레이아웃에 둠
//   - 레이아웃은 온보딩 안에서 주소가 바뀌어도 다시 만들어지지 않음
//   - 온보딩 밖으로 나갔다 오거나 새로고침하면 폼은 비워짐
//   - 그때 관점 답은 브라우저에 보존한 것으로 이어서 할지 물음
export default function OnboardingLayout({
  children,
}: LayoutProps<'/onboarding'>) {
  return <OnboardingFormProvider>{children}</OnboardingFormProvider>
}
