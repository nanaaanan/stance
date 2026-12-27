import { describe, expect, it } from 'vitest'
import { config } from '../config'
import {
  answerColumns,
  answersFromForm,
  answersFromRow,
  buildSnapshot,
  createdVisitHref,
  EMPTY_VISIT_FORM,
  formFromAnswers,
  isoFromKstInput,
  isVisitId,
  kstInputFromIso,
  missedUpdateReason,
  newVisitHref,
  parseNewVisitParams,
  quoteOnboarding,
  snapshotSchema,
  visitAnswersSchema,
  visitCreateSchema,
  visitUpdateSchema,
  type VisitAnswers,
} from './visit'

const APT = '11680-1'
const ID = '3f2b8c1e-5d4a-4b6f-9a1c-2e7d8f9a0b1c'
const policy = config.regulation.cost
// PostgREST가 주는 timestamptz 글자의 꼴
const TOKEN = '2026-12-27T04:31:58.911427+00:00'

const RESIDENCE: VisitAnswers = {
  viewpoint: 'residence',
  visitedAt: '2026-12-26T14:30:00+09:00',
  weather: 'clear',
  floor: 12,
  memo: '남향이고 조용함',
  nextAction: 'revisit',
  viewpointSame: true,
  lightLevel: 'bright',
  facing: 's',
  noiseLevel: 'quiet',
  noiseSource: '큰길',
  slope: 'flat',
}

const ASSET: VisitAnswers = {
  viewpoint: 'asset',
  visitedAt: null,
  weather: null,
  floor: null,
  memo: null,
  nextAction: 'keep',
  viewpointSame: false,
  jeonseListingCount: 12,
  jeonseAgentCount: 3,
  negoManwon: 5000,
  stressAnswer: 'tight',
}

const EMPTY_RESIDENCE = {
  viewpoint: 'residence',
  visitedAt: null,
  weather: null,
  floor: null,
  memo: null,
  nextAction: null,
  viewpointSame: null,
  lightLevel: null,
  facing: null,
  noiseLevel: null,
  noiseSource: null,
  slope: null,
}

describe('visitAnswersSchema', () => {
  it.each([
    ['다 채운 거주 답', RESIDENCE, true],
    ['다 채운 자산 답', ASSET, true],
    ['전부 비운 답', EMPTY_RESIDENCE, true],
    ['거주 답에 자산 칸이 섞임', { ...RESIDENCE, negoManwon: 100 }, false],
    ['자산 답에 거주 칸이 섞임', { ...ASSET, slope: 'flat' }, false],
    ['모르는 관점', { ...RESIDENCE, viewpoint: 'both' }, false],
    ['칸이 빠짐', { viewpoint: 'residence' }, false],
    ['목록에 없는 날씨', { ...RESIDENCE, weather: 'snow' }, false],
    ['지하 1층', { ...RESIDENCE, floor: -1 }, true],
    ['DB 칸이 담는 가장 높은 층', { ...RESIDENCE, floor: 32767 }, true],
    ['DB 칸을 넘는 층', { ...RESIDENCE, floor: 32768 }, false],
    [
      '이모지 100자 소음원',
      { ...RESIDENCE, noiseSource: '😀'.repeat(100) },
      true,
    ],
    ['소수인 층', { ...RESIDENCE, floor: 1.5 }, false],
    ['빈 메모', { ...RESIDENCE, memo: '' }, false],
    ['2000자 메모', { ...RESIDENCE, memo: 'a'.repeat(2000) }, true],
    ['2001자 메모', { ...RESIDENCE, memo: 'a'.repeat(2001) }, false],
    ['101자 소음원', { ...RESIDENCE, noiseSource: 'a'.repeat(101) }, false],
    [
      '시간대 없는 시각',
      { ...RESIDENCE, visitedAt: '2026-12-26T14:30' },
      false,
    ],
    ['매물 0건', { ...ASSET, jeonseListingCount: 0 }, true],
    ['매물 -1건', { ...ASSET, jeonseListingCount: -1 }, false],
    ['중개사 0곳', { ...ASSET, jeonseAgentCount: 0 }, false],
    ['네고 폭 0', { ...ASSET, negoManwon: 0 }, true],
    ['네고 폭 상한', { ...ASSET, negoManwon: 9999999 }, true],
    ['네고 폭 상한 초과', { ...ASSET, negoManwon: 10000000 }, false],
    ['목록에 없는 금리 답', { ...ASSET, stressAnswer: 'fine' }, false],
  ])('%s', (_name, body, ok) => {
    expect(visitAnswersSchema.safeParse(body).success).toBe(ok)
  })
})

describe('요청 본문', () => {
  it.each([
    [
      '표시그룹이 있는 곳',
      { aptSeq: APT, groupId: 'g1', answers: ASSET },
      true,
    ],
    ['표시그룹 없는 곳', { aptSeq: APT, groupId: null, answers: ASSET }, true],
    [
      '단지 번호 모양이 아님',
      { aptSeq: 'x', groupId: null, answers: ASSET },
      false,
    ],
    ['빈 표시그룹', { aptSeq: APT, groupId: '', answers: ASSET }, false],
    [
      '저장 당시 값을 보냄',
      { aptSeq: APT, groupId: null, answers: ASSET, snapshot: {} },
      false,
    ],
  ])('만들기: %s', (_name, body, ok) => {
    expect(visitCreateSchema.safeParse(body).success).toBe(ok)
  })

  it.each([
    [
      '기록 id, 표시, 답',
      { id: ID, updatedAt: TOKEN, answers: RESIDENCE },
      true,
    ],
    ['표시가 없음', { id: ID, answers: RESIDENCE }, false],
    [
      '표시가 시각 꼴이 아님',
      { id: ID, updatedAt: '2026-12-27 04:31:58+00', answers: RESIDENCE },
      false,
    ],
    [
      'id가 uuid가 아님',
      { id: 'new', updatedAt: TOKEN, answers: RESIDENCE },
      false,
    ],
    [
      '단지를 함께 보냄',
      { id: ID, updatedAt: TOKEN, aptSeq: APT, answers: RESIDENCE },
      false,
    ],
  ])('고쳐쓰기: %s', (_name, body, ok) => {
    expect(visitUpdateSchema.safeParse(body).success).toBe(ok)
  })

  it('기록 id는 uuid만 받는다', () => {
    expect(isVisitId(ID)).toBe(true)
    expect(isVisitId('new')).toBe(false)
    expect(isVisitId('')).toBe(false)
  })
})

describe('missedUpdateReason', () => {
  it('기록이 없으면 없는 기록이다', () => {
    expect(missedUpdateReason(null, RESIDENCE)).toBe('not_found')
  })

  it('기록의 관점이 보낸 답의 관점과 다르면 없는 기록이다', () => {
    expect(missedUpdateReason(ASSET, RESIDENCE)).toBe('not_found')
  })

  it('저장된 답이 보낸 답과 같으면 겹침이 아니다', () => {
    expect(missedUpdateReason({ ...RESIDENCE }, RESIDENCE)).toBe('same')
    expect(missedUpdateReason({ ...ASSET }, ASSET)).toBe('same')
  })

  it('방문 시각은 표기가 달라도 같은 시각이면 같다', () => {
    const stored = { ...RESIDENCE, visitedAt: '2026-12-26T05:30:00+00:00' }
    expect(missedUpdateReason(stored, RESIDENCE)).toBe('same')
  })

  it.each([
    ['글', { ...RESIDENCE, memo: '북향' }],
    ['고른 값', { ...RESIDENCE, slope: 'steep' as const }],
    ['방문 시각', { ...RESIDENCE, visitedAt: '2026-12-26T14:31:00+09:00' }],
    ['비운 방문 시각', { ...RESIDENCE, visitedAt: null }],
    ['비운 답', { ...RESIDENCE, floor: null }],
  ])('%s이 다르면 겹침이다', (_name, stored) => {
    expect(missedUpdateReason(stored, RESIDENCE)).toBe('conflict')
    expect(missedUpdateReason(RESIDENCE, stored)).toBe('conflict')
  })

  it('자산 관점의 칸이 다르면 겹침이다', () => {
    expect(missedUpdateReason({ ...ASSET, negoManwon: 3000 }, ASSET)).toBe(
      'conflict',
    )
  })
})

describe('answerColumns', () => {
  it('거주 답은 거주 칸만 담고 관점과 자산 칸은 담지 않는다', () => {
    expect(answerColumns(RESIDENCE)).toEqual({
      visited_at: '2026-12-26T14:30:00+09:00',
      weather: 'clear',
      floor: 12,
      memo: '남향이고 조용함',
      next_action: 'revisit',
      viewpoint_same: true,
      light_level: 'bright',
      facing: 's',
      noise_level: 'quiet',
      noise_source: '큰길',
      slope: 'flat',
    })
  })

  it('자산 답은 자산 칸만 담는다', () => {
    expect(answerColumns(ASSET)).toEqual({
      visited_at: null,
      weather: null,
      floor: null,
      memo: null,
      next_action: 'keep',
      viewpoint_same: false,
      jeonse_listing_count: 12,
      jeonse_agent_count: 3,
      nego_manwon: 5000,
      stress_answer: 'tight',
    })
  })
})

describe('answersFromRow', () => {
  const row = {
    viewpoint: 'asset',
    visited_at: '2026-12-26T05:30:00+00:00',
    weather: 'rain',
    floor: 3,
    memo: null,
    next_action: null,
    viewpoint_same: null,
    light_level: null,
    facing: null,
    noise_level: null,
    noise_source: null,
    slope: null,
    jeonse_listing_count: 4,
    jeonse_agent_count: 2,
    nego_manwon: 3000,
    stress_answer: 'holds',
  }

  it('행을 기록의 관점의 답으로 옮긴다', () => {
    expect(answersFromRow(row)).toEqual({
      viewpoint: 'asset',
      visitedAt: '2026-12-26T05:30:00+00:00',
      weather: 'rain',
      floor: 3,
      memo: null,
      nextAction: null,
      viewpointSame: null,
      jeonseListingCount: 4,
      jeonseAgentCount: 2,
      negoManwon: 3000,
      stressAnswer: 'holds',
    })
  })

  it('고쳐쓸 칸으로 다시 옮기면 처음 값과 같다', () => {
    const answers = answersFromRow(row)
    expect(answers).not.toBeNull()
    if (answers === null) return
    expect(answerColumns(answers)).toEqual({
      visited_at: row.visited_at,
      weather: row.weather,
      floor: row.floor,
      memo: row.memo,
      next_action: row.next_action,
      viewpoint_same: row.viewpoint_same,
      jeonse_listing_count: row.jeonse_listing_count,
      jeonse_agent_count: row.jeonse_agent_count,
      nego_manwon: row.nego_manwon,
      stress_answer: row.stress_answer,
    })
  })

  it.each([
    ['모르는 관점', { ...row, viewpoint: 'both' }],
    ['목록에 없는 값', { ...row, weather: 'snow' }],
  ])('%s이 섞인 행은 읽지 않는다', (_name, bad) => {
    expect(answersFromRow(bad)).toBeNull()
  })
})

describe('방문 시각', () => {
  it('입력칸의 값을 한국 시각으로 읽는다', () => {
    expect(isoFromKstInput('2026-12-26T14:30')).toBe(
      '2026-12-26T14:30:00+09:00',
    )
  })

  it.each(['', '2026-12-26', '2026-12-26 14:30', '2026-13-01T10:00'])(
    '쓸 수 없는 값 %j는 null',
    (value) => {
      expect(isoFromKstInput(value)).toBeNull()
    },
  )

  it('저장된 시각을 한국 시각의 입력값으로 돌려준다', () => {
    expect(kstInputFromIso('2026-12-26T05:30:00+00:00')).toBe(
      '2026-12-26T14:30',
    )
    // 한국 시각으로는 날짜가 넘어감
    expect(kstInputFromIso('2026-12-31T15:00:00Z')).toBe('2027-01-01T00:00')
    expect(kstInputFromIso('어제')).toBeNull()
  })

  it('읽은 값을 다시 입력값으로 돌리면 처음과 같다', () => {
    const iso = isoFromKstInput('2026-03-01T00:05')
    expect(iso).not.toBeNull()
    expect(kstInputFromIso(iso ?? '')).toBe('2026-03-01T00:05')
  })
})

describe('answersFromForm', () => {
  it('빈 폼은 전부 null인 답이 된다', () => {
    expect(answersFromForm('residence', EMPTY_VISIT_FORM)).toEqual({
      ok: true,
      answers: EMPTY_RESIDENCE,
    })
  })

  it('거주 폼의 글자를 답으로 바꾼다', () => {
    const result = answersFromForm('residence', {
      ...EMPTY_VISIT_FORM,
      visitedAt: '2026-12-26T14:30',
      weather: 'clear',
      floor: ' 12 ',
      memo: '  남향이고 조용함  ',
      nextAction: 'revisit',
      viewpointSame: 'yes',
      lightLevel: 'bright',
      facing: 's',
      noiseLevel: 'quiet',
      noiseSource: '큰길',
      slope: 'flat',
    })
    expect(result).toEqual({ ok: true, answers: RESIDENCE })
  })

  it('자산 폼은 자산 칸만 담고 적어 둔 거주 칸은 버린다', () => {
    const result = answersFromForm('asset', {
      ...EMPTY_VISIT_FORM,
      nextAction: 'keep',
      viewpointSame: 'no',
      jeonseListingCount: '12',
      jeonseAgentCount: '3',
      negoManwon: '5,000',
      stressAnswer: 'tight',
      slope: 'steep',
    })
    expect(result).toEqual({ ok: true, answers: ASSET })
  })

  it('이모지는 한 글자로 세어 서버와 같은 기준으로 받는다', () => {
    const result = answersFromForm('residence', {
      ...EMPTY_VISIT_FORM,
      noiseSource: '😀'.repeat(100),
    })
    expect(result.ok).toBe(true)
  })

  it('공백만 적은 글은 답하지 않은 것이다', () => {
    const result = answersFromForm('residence', {
      ...EMPTY_VISIT_FORM,
      memo: '   ',
      noiseSource: ' ',
    })
    expect(result).toEqual({ ok: true, answers: EMPTY_RESIDENCE })
  })

  it.each([
    ['floor', '1.5'],
    ['floor', '32768'],
    ['noiseSource', '😀'.repeat(101)],
    ['floor', '3층'],
    ['visitedAt', '2026-12-26'],
    ['memo', 'a'.repeat(2001)],
    ['noiseSource', 'a'.repeat(101)],
  ] as const)('거주 폼의 %s 칸에 %j를 적으면 그 칸의 오류', (field, value) => {
    const result = answersFromForm('residence', {
      ...EMPTY_VISIT_FORM,
      [field]: value,
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(Object.keys(result.errors)).toEqual([field])
  })

  it.each([
    ['jeonseListingCount', '-1'],
    ['jeonseListingCount', '2147483648'],
    ['jeonseAgentCount', '0'],
    ['jeonseAgentCount', '1e1'],
    ['negoManwon', '0.5'],
    ['negoManwon', '10000000'],
    ['stressAnswer', 'fine'],
  ] as const)('자산 폼의 %s 칸에 %j를 적으면 그 칸의 오류', (field, value) => {
    const result = answersFromForm('asset', {
      ...EMPTY_VISIT_FORM,
      [field]: value,
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(Object.keys(result.errors)).toEqual([field])
  })

  it('잘못 적은 칸이 둘이면 둘 다 알린다', () => {
    const result = answersFromForm('asset', {
      ...EMPTY_VISIT_FORM,
      floor: '1.5',
      jeonseAgentCount: '0',
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(Object.keys(result.errors).sort()).toEqual([
      'floor',
      'jeonseAgentCount',
    ])
  })
})

describe('formFromAnswers', () => {
  it.each([
    ['거주', RESIDENCE],
    ['자산', ASSET],
  ] as const)(
    '%s 답을 폼으로 옮겼다 되돌리면 처음과 같다',
    (_name, answers) => {
      expect(
        answersFromForm(answers.viewpoint, formFromAnswers(answers)),
      ).toEqual({ ok: true, answers })
    },
  )

  it('답하지 않은 칸과 반대 관점의 칸은 빈 글자다', () => {
    const form = formFromAnswers(ASSET)
    expect(form.weather).toBe('')
    expect(form.slope).toBe('')
    expect(form.viewpointSame).toBe('no')
    expect(form.negoManwon).toBe('5000')
  })
})

describe('buildSnapshot', () => {
  const now = new Date('2026-12-26T05:30:00.000Z')
  const group = {
    validCount: 5,
    minPriceManwon: 90000,
    maxPriceManwon: 100000,
    minAreaM2: 84.9,
    maxAreaM2: 84.9,
    statsWindowEndYm: '2026-11',
  }
  const budget = { maxPriceManwon: 200000, asOf: '2026-12-20' }

  it('가격, 판정, 예산을 함께 남긴다', () => {
    const snapshot = buildSnapshot({
      now,
      viewpoint: 'asset',
      group,
      budget,
      policy,
    })
    expect(snapshot).toEqual({
      version: 1,
      captured_at: '2026-12-26T05:30:00.000Z',
      viewpoint: 'asset',
      price: {
        min_manwon: 90000,
        max_manwon: 100000,
        valid_count: 5,
        window_end_ym: '2026-11',
      },
      verdict: { kind: 'comfortable' },
      budget: { max_price_manwon: 200000, as_of: '2026-12-20' },
    })
    expect(snapshotSchema.safeParse(snapshot).success).toBe(true)
  })

  it('예산이 모자라면 모자란 금액이 판정에 담긴다', () => {
    const snapshot = buildSnapshot({
      now,
      viewpoint: 'asset',
      group,
      budget: { maxPriceManwon: 50000, asOf: '2026-12-20' },
      policy,
    })
    expect(snapshot.verdict?.kind).toBe('over')
    expect(snapshotSchema.safeParse(snapshot).success).toBe(true)
  })

  it('표시그룹이 없으면 가격과 판정을 비운다', () => {
    const snapshot = buildSnapshot({
      now,
      viewpoint: 'residence',
      group: null,
      budget,
      policy,
    })
    expect(snapshot.price).toEqual({
      min_manwon: null,
      max_manwon: null,
      valid_count: null,
      window_end_ym: null,
    })
    expect(snapshot.verdict).toBeNull()
    expect(snapshot.budget).toEqual({
      max_price_manwon: 200000,
      as_of: '2026-12-20',
    })
  })

  it('저장한 예산이 없으면 예산과 판정을 비우고 가격은 남긴다', () => {
    const snapshot = buildSnapshot({
      now,
      viewpoint: 'residence',
      group,
      budget: null,
      policy,
    })
    expect(snapshot.budget).toBeNull()
    expect(snapshot.verdict).toBeNull()
    expect(snapshot.price.min_manwon).toBe(90000)
  })

  it('창 안에 유효 거래가 없는 0건은 null로 바꾸지 않는다', () => {
    const snapshot = buildSnapshot({
      now,
      viewpoint: 'asset',
      group: {
        ...group,
        validCount: 0,
        minPriceManwon: null,
        maxPriceManwon: null,
      },
      budget,
      policy,
    })
    expect(snapshot.price.valid_count).toBe(0)
    expect(snapshot.verdict).toEqual({ kind: 'no_trade' })
  })

  it('모르는 칸이 섞인 저장 당시 값은 읽지 않는다', () => {
    const snapshot = buildSnapshot({
      now,
      viewpoint: 'asset',
      group,
      budget,
      policy,
    })
    expect(snapshotSchema.safeParse({ ...snapshot, version: 2 }).success).toBe(
      false,
    )
    expect(snapshotSchema.safeParse({ ...snapshot, extra: 1 }).success).toBe(
      false,
    )
  })
})

describe('체크리스트 주소', () => {
  it('표시그룹이 있으면 주소에 함께 싣는다', () => {
    expect(newVisitHref({ aptSeq: APT, groupId: 'g1' })).toBe(
      '/my/visit/new?apt=11680-1&group=g1',
    )
    expect(newVisitHref({ aptSeq: APT, groupId: null })).toBe(
      '/my/visit/new?apt=11680-1',
    )
  })

  it.each([
    [
      { apt: APT, group: 'g1' },
      { aptSeq: APT, groupId: 'g1' },
    ],
    [{ apt: APT }, { aptSeq: APT, groupId: null }],
    [{}, null],
    [{ apt: 'abc' }, null],
    [{ apt: [APT, APT] }, null],
    [{ apt: APT, group: '' }, null],
    [{ apt: APT, group: ['g1', 'g2'] }, null],
    [{ apt: APT, group: 'g'.repeat(65) }, null],
  ])('%j', (raw, expected) => {
    expect(parseNewVisitParams(raw)).toEqual(expected)
  })
})

describe('createdVisitHref', () => {
  it('방금 만든 기록의 주소에는 표시가 붙는다', () => {
    expect(createdVisitHref(ID)).toBe(`/my/visit/${ID}?created=1`)
  })
})

describe('quoteOnboarding', () => {
  const answers = { q1: 'yes', q2: 'limit', q3: 'fine', q4: 'not_yet' } as const

  it('고른 답의 문장을 질문과 함께 돌려준다', () => {
    expect(quoteOnboarding('q3', answers)).toEqual({
      question: '살기 좋은 집이라면, 5년간 값이 오르지 않아도 괜찮으신가요?',
      answer: '괜찮다',
    })
    expect(quoteOnboarding('q2', answers)?.answer).toBe(
      '한도까지 쓰더라도 원하는 집을 사고 싶습니다',
    )
    expect(quoteOnboarding('q4', answers)?.answer).toBe(
      '아직 생각해 본 적 없다',
    )
  })

  it('온보딩 답이 없으면 null', () => {
    expect(quoteOnboarding('q3', null)).toBeNull()
  })
})
