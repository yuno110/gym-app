import { describe, expect, test } from 'vitest'
import type { CenterSettings } from '../../../../contracts/generated/admin/types.gen.js'
import {
  changedRules,
  followRules,
  ruleFacts,
  rulesForm,
  rulesSchema,
  ruleSay,
  saveSettings,
  settingsOf,
  summaryLine,
  typedSay,
  type RulesForm,
} from './rules-form'

const NOW: CenterSettings = { openBeforeMin: 10_080, bookBeforeMin: 30, cancelBeforeMin: 60, remindBeforeMin: 60, waitCapacity: 3 }
const form = (typed: Partial<RulesForm> = {}, now = NOW): RulesForm => ({ ...rulesForm(now), ...typed })
/** 칸마다의 오류. 센터 생성처럼 저장된 값이 없으면 now를 null로 준다. */
function problems(typed: Partial<RulesForm>, now: CenterSettings | null = NOW) {
  const { error } = rulesSchema(now ?? undefined).safeParse(form(typed, now ?? NOW))
  return Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path[0], message]))
}

const OVER = '최대 1년까지 정할 수 있어요.'
const TIMES = ['openBeforeMin', 'bookBeforeMin', 'cancelBeforeMin', 'remindBeforeMin'] as const

test('지금 값 그대로는 고칠 것이 없다', () => {
  expect(problems({})).toEqual({})
})

describe('빈 칸과 숫자', () => {
  test('비우면 무엇을 적을지 칸마다 알린다', () => {
    expect(problems({ openBeforeMin: '', bookBeforeMin: ' ', cancelBeforeMin: '', remindBeforeMin: '', waitCapacity: '' })).toEqual({
      openBeforeMin: '예약 오픈 시간을 분으로 입력해 주세요.',
      bookBeforeMin: '예약 마감 시간을 분으로 입력해 주세요.',
      cancelBeforeMin: '취소 마감 시간을 분으로 입력해 주세요.',
      remindBeforeMin: '수업 시작 전 알림 시간을 분으로 입력해 주세요.',
      waitCapacity: '대기 정원을 입력해 주세요. 받지 않으면 0을 적어 주세요.',
    })
  })

  test.each(['1.5', '-1', '１２０', '1e3', '1,440', '0x10', '육십', '+5', '6 0'])('%s는 숫자로 받지 않는다', (typed) => {
    expect(problems({ cancelBeforeMin: typed, waitCapacity: typed })).toEqual({
      cancelBeforeMin: '취소 마감은 0 이상의 숫자로 입력해 주세요.',
      waitCapacity: '대기 정원은 0 이상의 숫자로 입력해 주세요.',
    })
  })

  test('0은 알림만 받지 않는다', () => {
    expect(problems({ bookBeforeMin: '0', cancelBeforeMin: '0', remindBeforeMin: '0', waitCapacity: '0' })).toEqual({
      remindBeforeMin: '수업 시작 전 알림은 1 이상의 숫자로 입력해 주세요.',
    })
  })
})

describe('1년', () => {
  test('525,600까지 받고 525,601은 막는다', () => {
    for (const name of TIMES) {
      const rest = name === 'bookBeforeMin' ? { openBeforeMin: '525600' } : {}
      if (name !== 'bookBeforeMin') expect(problems({ [name]: '525600' })).toEqual({})
      expect(problems({ ...rest, [name]: '525601' })[name]).toBe(OVER)
    }
    expect(problems({ openBeforeMin: '525600', bookBeforeMin: '525599' })).toEqual({})
  })

  test.each(['2147483648', '99999999999999999999'])('서버가 담지 못하는 %s도 1년을 말하고, 대기 정원은 담을 수 있는 수를 말한다', (typed) => {
    expect(problems({ openBeforeMin: typed, waitCapacity: typed })).toEqual({
      openBeforeMin: OVER,
      waitCapacity: '대기 정원은 2,147,483,647 이하의 숫자로 입력해 주세요.',
    })
    expect(problems({ waitCapacity: '2147483647' })).toEqual({})
  })

  test('이미 저장된 더 큰 값은 그대로 두면 막지 않고, 다른 큰 값으로 바꾸면 막는다', () => {
    const old = { ...NOW, openBeforeMin: 600_000 }
    expect(problems({ cancelBeforeMin: '120' }, old)).toEqual({})
    expect(problems({ openBeforeMin: '0600000 ' }, old)).toEqual({})
    expect(problems({ openBeforeMin: '599999' }, old)).toEqual({ openBeforeMin: OVER })
    expect(problems({ openBeforeMin: '600001' }, old)).toEqual({ openBeforeMin: OVER })
    // 같은 수여도 저장된 칸이 다르면 새 값이다.
    expect(problems({ cancelBeforeMin: '600000' }, old)).toEqual({ cancelBeforeMin: OVER })
  })

  test('저장된 값이 없는 센터 생성에서는 큰 값을 모두 막는다', () => {
    expect(problems({ openBeforeMin: '600000' }, null)).toEqual({ openBeforeMin: OVER })
  })
})

describe('예약 오픈과 예약 마감', () => {
  test.each(['30', '29'])('오픈 %s분은 마감 30분보다 크지 않아 두 칸에 알린다', (open) => {
    expect(problems({ openBeforeMin: open })).toEqual({
      openBeforeMin: '예약 오픈은 예약 마감보다 커야 해요.',
      bookBeforeMin: '예약 마감은 예약 오픈보다 작아야 해요.',
    })
  })
  test('한 분만 커도 된다', () => {
    expect(problems({ openBeforeMin: '31' })).toEqual({})
  })
  test('한쪽이 틀렸으면 순서는 말하지 않는다', () => {
    expect(problems({ openBeforeMin: '' })).toEqual({ openBeforeMin: '예약 오픈 시간을 분으로 입력해 주세요.' })
  })
})

test('위쪽 요약에서만 1년 앞에 칸 이름을 붙인다', () => {
  expect(summaryLine('cancelBeforeMin', OVER)).toBe('취소 마감: 최대 1년까지 정할 수 있어요.')
  expect(summaryLine('openBeforeMin', '예약 오픈은 예약 마감보다 커야 해요.')).toBe('예약 오픈은 예약 마감보다 커야 해요.')
})

test.each([
  ['openBeforeMin', 10_080, '수업 시작 7일 전'],
  ['openBeforeMin', 525_600, '수업 시작 365일 전'],
  ['cancelBeforeMin', 90, '수업 시작 1시간 30분 전'],
  ['bookBeforeMin', 0, '수업 시작할 때'],
  ['waitCapacity', 0, '대기를 받지 않음'],
  ['waitCapacity', 1_200, '수업마다 1,200명'],
] as const)('%s %i은 "%s"', (name, value, say) => {
  expect(ruleSay(name, value)).toBe(say)
})

test('적는 중인 칸은 숫자일 때만 풀어 보인다', () => {
  expect([' 90 ', '', '1.5', '９０', '99999999999'].map((text) => typedSay('cancelBeforeMin', text))).toEqual([
    '수업 시작 1시간 30분 전',
    undefined,
    undefined,
    undefined,
    undefined,
  ])
})

describe('바꾼 칸', () => {
  test('글자가 달라도 같은 수면 바꾼 것이 아니고, 비운 칸은 바꾼 것이다', () => {
    expect(changedRules(form({ openBeforeMin: '010080', waitCapacity: ' 3 ' }), NOW)).toEqual([])
    expect(changedRules(form({ waitCapacity: '' }), NOW).map(({ name }) => name)).toEqual(['waitCapacity'])
  })

  test('현재값이 바뀌면 고치지 않은 칸만 따라가고 고친 칸은 남는다', () => {
    const after = { ...NOW, openBeforeMin: 20_160, cancelBeforeMin: 240 }
    expect(followRules(form({ cancelBeforeMin: '180', waitCapacity: '' }), NOW, after)).toEqual({
      openBeforeMin: '20160',
      bookBeforeMin: '30',
      cancelBeforeMin: '180',
      remindBeforeMin: '60',
      waitCapacity: '',
    })
  })

  test('확인창에는 바뀌는 칸만 지금 값과 저장할 값을 보인다', () => {
    expect(ruleFacts(form({ openBeforeMin: '1440', waitCapacity: '0' }), NOW)).toEqual([
      { name: '예약 오픈', lines: ['지금 10,080분, 수업 시작 7일 전', '저장하면 1,440분, 수업 시작 1일 전'] },
      { name: '대기 정원', lines: ['지금 3명, 수업마다 3명', '저장하면 0명, 대기를 받지 않음'] },
    ])
  })
})

test('고치지 않은 칸도 저장된 값 그대로 다섯을 모두 보내고, 결과를 물을 때도 같은 다섯이다', () => {
  const old = { ...NOW, openBeforeMin: 600_000 }
  const typed = form({ cancelBeforeMin: ' 0180 ' }, old)
  const saved = { ...old, cancelBeforeMin: 180 }
  expect(settingsOf(typed)).toEqual(saved)
  expect(saveSettings('c1', typed)).toMatchObject({ operation: 'update_center_settings', centerId: 'c1', input: saved, confirm: 'x8' })
})
