import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '개인정보 처리방침 | stance',
}

const CONTACT = 'stance.help@gmail.com'

// 이 화면의 항목은 실제로 저장하는 것과 같아야 함
//   - 사용자별 테이블에 열을 더하거나 외부 서비스를 붙이면 여기도 고칠 것
const STORED = [
  {
    title: '예산',
    detail:
      '계산해서 나온 구매 가능 금액, 현금, 대출 금액, 한도를 정한 규제의 종류와 계산한 날짜. 소득과 기존 대출 상환액은 계산에만 쓰고 저장하지 않습니다.',
  },
  {
    title: '관점 진단',
    detail: '질문 4개에 고른 답과 직접 고른 관점.',
  },
  {
    title: '저장한 단지',
    detail: '저장한 단지와 면적, 저장한 시각.',
  },
  {
    title: '임장 기록',
    detail:
      '체크리스트에 적은 답과 메모, 방문 시각, 기록할 때의 시세와 예산, 예산 판정. 메모에는 연락처 같은 개인정보를 적지 않기를 권합니다.',
  },
  {
    title: '구글 계정 정보',
    detail:
      '구글 계정에 연결한 경우에만 구글이 알려 주는 이메일 주소, 이름, 프로필 사진 주소. 비밀번호는 받지 않습니다.',
  },
]

const PROCESSORS = [
  { name: 'Supabase', role: '위의 기록과 로그인 정보를 보관하는 데이터베이스' },
  { name: 'Vercel', role: '사이트를 내보내는 서버' },
  { name: 'Google', role: '구글 계정에 연결할 때의 본인 확인' },
  {
    name: 'Sentry',
    role: '화면에서 난 오류의 수집. 입력한 금액, 쿠키, 계정 정보는 보내지 않습니다',
  },
]

export default function PrivacyPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-5 py-10 text-sm leading-[1.75] md:py-14">
      <h1 className="text-2xl font-bold">개인정보 처리방침</h1>

      <section aria-labelledby="privacy-start" className="flex flex-col gap-3">
        <h2 id="privacy-start" className="text-xl font-bold">
          로그인 없이 시작합니다
        </h2>
        <p>
          처음 들어오면 이름 없는 익명 계정이 만들어지고, 그 계정을 알아보는
          값이 이 브라우저의 쿠키에 남습니다. 아래의 기록은 그 계정에 묶입니다.
          쿠키를 지우면 익명 계정의 기록은 다시 열 수 없습니다.
        </p>
        <p>
          저장한 단지 화면에서 구글 계정에 연결하면 다른 기기에서도 같은 기록을
          이어 쓸 수 있습니다. 연결은 선택입니다.
        </p>
      </section>

      <section aria-labelledby="privacy-stored" className="flex flex-col gap-3">
        <h2 id="privacy-stored" className="text-xl font-bold">
          저장하는 것
        </h2>
        <dl className="flex flex-col gap-4 rounded-2xl bg-muted px-5 py-5">
          {STORED.map((item) => (
            <div key={item.title}>
              <dt className="font-semibold">{item.title}</dt>
              <dd className="text-sub-foreground">{item.detail}</dd>
            </div>
          ))}
        </dl>
        <p>
          관점 진단의 답과 마지막으로 본 온보딩 단계는 이 브라우저의 저장소에도
          남습니다. 쿠키만 지우면 이 답은 남아 있다가 새 익명 계정에 다시
          올라갑니다.
        </p>
        <p>기록은 본인 계정으로만 읽고 고칠 수 있습니다.</p>
      </section>

      <section aria-labelledby="privacy-use" className="flex flex-col gap-3">
        <h2 id="privacy-use" className="text-xl font-bold">
          쓰는 곳
        </h2>
        <p>
          저장한 기록은 본인의 화면에 다시 보여 주는 데만 씁니다. 광고에 쓰지
          않고 다른 곳에 팔거나 넘기지 않습니다.
        </p>
        <p>기록은 지워 달라고 요청하실 때까지 보관합니다.</p>
      </section>

      <section
        aria-labelledby="privacy-processors"
        className="flex flex-col gap-3"
      >
        <h2 id="privacy-processors" className="text-xl font-bold">
          함께 쓰는 서비스
        </h2>
        <dl className="flex flex-col gap-4 rounded-2xl bg-muted px-5 py-5">
          {PROCESSORS.map((item) => (
            <div key={item.name}>
              <dt className="font-semibold">{item.name}</dt>
              <dd className="text-sub-foreground">{item.role}</dd>
            </div>
          ))}
        </dl>
        <p>
          사이트에 접속하면 IP 주소 같은 접속 정보가 위 서비스에 전달됩니다.
        </p>
      </section>

      <section aria-labelledby="privacy-delete" className="flex flex-col gap-3">
        <h2 id="privacy-delete" className="text-xl font-bold">
          지우기와 문의
        </h2>
        <p>
          저장한 단지는 화면에서 직접 풀 수 있고, 체험용 예시는 저장한 단지
          화면의 예시 지우기로 지웁니다. 직접 쓴 임장 기록이나 계정 전체를
          지우려면 아래 주소로 알려 주세요. 구글 계정에 연결한 경우에는 그
          계정의 이메일로 보내 주시면 본인 확인이 됩니다.
        </p>
        <p>
          <a
            href={`mailto:${CONTACT}`}
            className="font-semibold text-primary-soft-foreground underline underline-offset-4"
          >
            {CONTACT}
          </a>
        </p>
      </section>
    </div>
  )
}
