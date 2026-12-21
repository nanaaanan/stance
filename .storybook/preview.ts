import type { Preview } from '@storybook/nextjs-vite'
// 앱의 layout.tsx와 같은 순서로 불러옴
//   - 순서가 다르면 글꼴과 토큰이 앱 화면과 달라짐
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import '../src/app/globals.css'

const preview: Preview = {
  parameters: {
    nextjs: { appDirectory: true },
  },
}

export default preview
