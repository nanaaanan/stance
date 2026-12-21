import type { StorybookConfig } from '@storybook/nextjs-vite'

const config: StorybookConfig = {
  framework: '@storybook/nextjs-vite',
  // 데이터 상태를 그리는 컴포넌트만 대상
  //   - components/ui의 shadcn 생성물과 서버 페이지는 이야기를 만들지 않음
  stories: ['../src/components/**/*.stories.tsx'],
  addons: ['@storybook/addon-a11y'],
  core: { disableTelemetry: true },
}

export default config
