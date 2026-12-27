const CHANNEL = 'stance.account'

// 이 탭이 보낸 알림을 가려내는 값
//   - 같은 탭 안이라도 채널 객체가 다르면 자기가 보낸 알림을 받음
//   - 가려내지 않으면 알린 탭이 스스로를 새로 읽고 다시 알리기를 되풀이
const TAB_ID = Math.random().toString(36).slice(2)

// 이 브라우저의 계정이 다른 사용자로 바뀌었음을 다른 탭에 알림
//   - 채널이 없는 브라우저에서는 알리지 않고 넘어감
export function announceAccountChange(): void {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage(TAB_ID)
  channel.close()
}

export function onAccountChange(listener: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = (event: MessageEvent<unknown>) => {
    if (event.data !== TAB_ID) listener()
  }
  return () => channel.close()
}
