import { describe, expect, test } from 'vitest'
import {
  applyChanges, changeEffects, changeFacts, changesOf, classEditForm, editSchema, followEdit, isLongAfter, isReserved, isStartMoved,
  needsAsk, overOf, pastOf, patchOf, updateClassOf, type ClassEditForm, type EditFill,
} from './class-patch'
import type { AdminClass } from './class-phase'

const YEAR = '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.'
const kst = (value: string) => new Date(`${value}+09:00`).toISOString()

/** 본문의 시각은 한국 시각으로 적어 보낸다. */
const sent = (value: string) => `${value}+09:00`

const CLS: AdminClass = {
  classId: 'k13',
  title: '강사 연습 수업',
  description: '첫 줄\n둘째 줄',
  instructorName: '최보기',
  classTypeId: 'type-yoga',
  classTypeName: '요가',
  startsAt: kst('2027-01-14T10:00:00'),
  endsAt: kst('2027-01-14T10:50:00'),
  opensAt: kst('2027-01-07T10:00:00'),
  bookingClosesAt: kst('2027-01-14T09:30:00'),
  cancelClosesAt: kst('2027-01-14T09:00:00'),
  remindAt: kst('2027-01-14T08:00:00'),
  capacity: 10,
  waitCapacity: 0,
  confirmedCount: 0,
  waitingCount: 0,
  isVisible: false,
  cancelledAt: null,
}

/** 사용자가 칸을 차례로 고친 뒤의 화면. 시작을 고치면 종료와 네 시각이 따라온다. */
function edit(steps: Partial<ClassEditForm>[], cls = CLS): ClassEditForm {
  let { form, fill }: { form: ClassEditForm; fill: EditFill } = applyChanges({}, cls)
  for (const step of steps) {
    for (const [name, value] of Object.entries(step)) {
      form = { ...form, [name]: value }
      const next = followEdit(form, name as keyof ClassEditForm, cls, fill)
      fill = next.fill
      form = { ...form, ...next.set }
    }
  }
  return form
}
const bodyOf = (steps: Partial<ClassEditForm>[], cls = CLS) => patchOf(edit(steps, cls), cls)
const problems = (form: Partial<ClassEditForm>, cls = CLS) =>
  Object.fromEntries(
    (editSchema(cls).safeParse({ ...classEditForm(cls), ...form }).error?.issues ?? []).map(({ path, message }) => [path[0], message]),
  )

describe('명세의 경로별 표: 바꾼 것만 보낸다', () => {
  const at15 = sent('2027-01-15T11:00:00')
  test.each<[string, Partial<ClassEditForm>[], object]>([
    ['바꾼 것 없음', [], {}],
    ['제목', [{ title: '새 제목' }], { title: '새 제목' }],
    ['설명 비우기', [{ description: '' }], { description: '' }],
    ['강사 비우기', [{ instructorName: '' }], { instructorName: '' }],
    ['제목, 설명, 강사', [{ title: 'ㄱ', description: 'ㄴ', instructorName: 'ㄷ' }], { title: 'ㄱ', description: 'ㄴ', instructorName: 'ㄷ' }],
    ['시작, 종료는 같은 길이', [{ startDate: '2027-01-15', startTime: '11:00' }], { startsAt: at15, endsAt: sent('2027-01-15T11:50:00') }],
    [
      '시작과 종료를 따로',
      [{ startDate: '2027-01-15', startTime: '11:00' }, { endTime: '12:30' }],
      { startsAt: at15, endsAt: sent('2027-01-15T12:30:00') },
    ],
    ['시작만 옮기고 종료는 원래대로', [{ startTime: '09:40' }, { endTime: '10:50' }], { startsAt: sent('2027-01-14T09:40:00') }],
    ['종료만', [{ endTime: '11:10' }], { endsAt: sent('2027-01-14T11:10:00') }],
    ['종류', [{ classTypeId: 'type-pilates' }], { classTypeId: 'type-pilates' }],
    ['미노출에서 노출로', [{ visibility: 'shown' }], { isVisible: true }],
    ['예약 오픈만', [{ opensAt: '2027-01-08T10:00' }], { opensAt: sent('2027-01-08T10:00:00') }],
    [
      '네 시각 모두',
      [{ opensAt: '2027-01-08T10:00', bookingClosesAt: '2027-01-14T10:00', cancelClosesAt: '2027-01-14T10:00', remindAt: '2027-01-14T09:59' }],
      {
        opensAt: sent('2027-01-08T10:00:00'), bookingClosesAt: sent('2027-01-14T10:00:00'), cancelClosesAt: sent('2027-01-14T10:00:00'),
        remindAt: sent('2027-01-14T09:59:00'),
      },
    ],
    [
      '여러 가지. 시작을 옮기면 네 시각은 없다',
      [{ opensAt: '2027-01-08T10:00', title: 'ㄱ', classTypeId: 'type-pilates', startDate: '2027-01-15', startTime: '11:00', visibility: 'shown' }],
      { title: 'ㄱ', classTypeId: 'type-pilates', isVisible: true, startsAt: at15, endsAt: sent('2027-01-15T11:50:00') },
    ],
  ])('%s', (_, steps, body) => {
    expect(bodyOf(steps)).toEqual(body)
    expect(Object.keys(changesOf(edit(steps), CLS)).length > 0).toBe(Object.keys(body).length > 0)
  })

  test('노출에서 미노출로', () => {
    expect(bodyOf([{ visibility: 'hidden' }], { ...CLS, isVisible: true })).toEqual({ isVisible: false })
  })

  test('바꿨다가 되돌린 칸은 보내지 않는다. 시작을 되돌리면 직접 고친 시각도 돌아온다', () => {
    expect(bodyOf([{ title: 'ㄱ' }, { title: CLS.title }, { description: '첫 줄\r\n둘째 줄' }])).toEqual({})
    const back = [{ startDate: '2027-01-20', startTime: '23:40' }, { startDate: '2027-01-14', startTime: '10:00' }]
    expect(edit(back)).toEqual(classEditForm(CLS))
    expect(bodyOf([{ remindAt: '2027-01-14T07:00' }, ...back])).toEqual({ remindAt: sent('2027-01-14T07:00:00') })
  })

  test('명령에는 수업과 바꾼 키만 있고 사유가 없다', () => {
    const command = updateClassOf('c1', CLS, bodyOf([{ title: 'ㄱ' }]))
    expect(command).toMatchObject({ operation: 'update_class', centerId: 'c1', confirm: 'x8' })
    expect(command.input).toEqual({ classId: 'k13', title: 'ㄱ' })
    expect(command.rereads).toEqual(['class', 'classRoster', 'classes', 'member'])
  })
})

describe('시작을 옮길 때', () => {
  test('자정을 넘는 수업도 길이가 같고, 종료 날짜가 따라간다', () => {
    const night = { ...CLS, startsAt: kst('2027-01-14T23:30:00'), endsAt: kst('2027-01-15T00:20:00') }
    expect(edit([{ startTime: '22:00' }], night)).toMatchObject({ endDate: '2027-01-14', endTime: '22:50' })
    expect(edit([{ startDate: '2027-01-31' }], night)).toMatchObject({ endDate: '2027-02-01', endTime: '00:20' })
    expect(edit([{ startTime: '23:50' }])).toMatchObject({ endDate: '2027-01-15', endTime: '00:40' })
  })

  test('종료를 고친 뒤에는 새 길이로 따라간다. 시작을 덜 골랐으면 그대로 둔다', () => {
    expect(edit([{ endTime: '11:30' }, { startTime: '12:00' }])).toMatchObject({ endTime: '13:30' })
    const half = edit([{ startTime: '' }])
    expect(half).toMatchObject({ endTime: '10:50', opensAt: '2027-01-07T10:00' })
    expect(isStartMoved(half, CLS)).toBe(true)
  })

  test('연도를 치는 중간의 날짜로는 종료와 네 시각을 채우지 않는다', () => {
    for (const startDate of ['0002-01-20', '0020-01-20', '0202-01-20']) {
      expect(edit([{ startDate }]), startDate).toEqual({ ...classEditForm(CLS), startDate })
    }
    expect(edit([{ startDate: '0202-01-20' }, { startDate: '2027-01-20' }])).toMatchObject({ endDate: '2027-01-20', opensAt: '2027-01-13T10:00' })
  })

  // 연도를 27로만 치면 0027년이 된다. 그 시작으로 길이를 세면 바로잡을 때 종료가 4027년이 된다.
  test('시작이 틀린 동안 직접 적은 종료는 시작을 바로잡아도 그대로다', () => {
    const end = { endDate: '2027-01-15', endTime: '12:30' }
    const wrong: [string, Partial<ClassEditForm>[]][] = [
      ['연도를 27로 침', [{ startDate: '0027-01-15', startTime: '11:00' }, end, { startDate: '2027-01-15' }]],
      ['1999년', [{ startDate: '1999-01-15', startTime: '11:00' }, end, { startDate: '2027-01-15' }]],
      ['시작 시각을 지움', [{ startDate: '2027-01-15', startTime: '' }, end, { startTime: '11:00' }]],
      // 바로잡으며 치는 중간의 날짜로도 길이를 세지 않는다.
      [
        '일까지 다시 침',
        [{ startDate: '0027-01-20', startTime: '11:00' }, end, { startDate: '2027-01-20' }, { startDate: '2027-01-01' }, { startDate: '2027-01-15' }],
      ],
    ]
    for (const [name, steps] of wrong) {
      expect(bodyOf(steps), name).toEqual({ startsAt: sent('2027-01-15T11:00:00'), endsAt: sent('2027-01-15T12:30:00') })
    }
    const back = [{ startDate: '0027-01-14' }, { endTime: '11:30' }, { startDate: '2027-01-14' }]
    expect(bodyOf(back)).toEqual({ endsAt: sent('2027-01-14T11:30:00') })
    // 시작보다 앞이면 원래의 검사가 막는다.
    expect(problems(edit([{ startDate: '0027-01-20' }, { endTime: '11:30' }, { startDate: '2027-01-20' }]))).toEqual({
      endDate: '종료 날짜는 시작 날짜와 같거나 뒤여야 해요.',
    })
    // 시작이 맞을 때 종료를 다시 고치면 그 길이로 따라간다.
    expect(edit([...back, { startTime: '10:10' }])).toMatchObject({ endTime: '11:30' })
    expect(edit([...back, { endTime: '11:20' }, { startTime: '12:00' }])).toMatchObject({ endTime: '13:20' })
  })

  test('칸에 보이는 네 시각은 서버가 옮기는 값과 같다. 초가 있어도 그만큼 옮긴다', () => {
    const odd = { ...CLS, startsAt: kst('2027-01-14T10:00:30'), remindAt: kst('2027-01-14T08:00:40') }
    // 서버: 새 시작(11:00:00) - 옛 시작(10:00:30) = 59분 30초
    expect(edit([{ startDate: '2027-01-14', startTime: '11:00' }], odd)).toMatchObject({
      opensAt: '2027-01-07T10:59', bookingClosesAt: '2027-01-14T10:29', cancelClosesAt: '2027-01-14T09:59', remindAt: '2027-01-14T09:00',
    })
    expect(bodyOf([{ title: 'ㄱ' }], odd)).toEqual({ title: 'ㄱ' })
  })
})

describe('검사는 합친 최종값으로 한다', () => {
  test.each<[string, Partial<ClassEditForm>, Record<string, string>]>([
    ['그대로', {}, {}],
    ['공백뿐인 제목', { title: ' ' }, { title: '제목을 입력해 주세요.' }],
    ['제목 101자', { title: '가'.repeat(101) }, { title: '제목은 100자까지 적을 수 있어요.' }],
    ['종류 비움', { classTypeId: '' }, { classTypeId: '수업 종류를 골라 주세요.' }],
    ['종료가 시작과 같음', { endTime: '10:00' }, { endTime: '종료 시각은 시작 시각보다 뒤여야 해요.' }],
    ['종료 날짜가 앞', { endDate: '2027-01-13' }, { endDate: '종료 날짜는 시작 날짜와 같거나 뒤여야 해요.' }],
    ['오픈이 예약 마감과 같음', { opensAt: '2027-01-14T09:30' }, { opensAt: '예약 오픈은 예약 마감보다 앞서야 해요.' }],
    ['예약 마감이 시작과 같음', { bookingClosesAt: '2027-01-14T10:00' }, {}],
    ['예약 마감이 시작 뒤', { bookingClosesAt: '2027-01-14T10:01' }, { bookingClosesAt: '예약 마감은 시작과 같거나 앞서야 해요.' }],
    ['취소 마감이 시작 뒤', { cancelClosesAt: '2027-01-14T10:01' }, { cancelClosesAt: '취소 마감은 시작과 같거나 앞서야 해요.' }],
    ['알림이 1분 전', { remindAt: '2027-01-14T09:59' }, {}],
    ['알림이 시작과 같음', { remindAt: '2027-01-14T10:00' }, { remindAt: '시작 전 알림은 시작 1분 전까지 정할 수 있어요.' }],
    ['빈 시각', { remindAt: '' }, { remindAt: '시작 전 알림 시각을 골라 주세요.' }],
    ['시작 시각 비움', { startTime: '' }, { startTime: '시작 시각을 골라 주세요.' }],
    ['시작 날짜의 연도가 두 자리', { startDate: '0027-01-14' }, { startDate: YEAR }],
    ['종료 날짜의 연도가 두 자리', { endDate: '0027-01-14' }, { endDate: YEAR }],
    ['예약 오픈의 연도가 두 자리', { opensAt: '0027-01-07T10:00' }, { opensAt: YEAR }],
    ['예약 마감의 연도가 두 자리', { bookingClosesAt: '0027-01-14T09:30' }, { bookingClosesAt: YEAR }],
    ['취소 마감의 연도가 두 자리', { cancelClosesAt: '0027-01-14T09:00' }, { cancelClosesAt: YEAR }],
    ['시작 전 알림의 연도가 두 자리', { remindAt: '0027-01-14T08:00' }, { remindAt: YEAR }],
    ['마지막 날을 넘김', { startDate: '9999-12-31', endDate: '9999-12-31' }, { startDate: '9999-12-30까지의 날짜로 골라 주세요.' }],
  ])('%s', (_, form, expected) => {
    expect(problems(form)).toEqual(expected)
  })

  test('바꾸지 않은 시작과 종료 날짜는 하한으로 막지 않는다. 다른 검사는 그대로다', () => {
    const old = {
      ...CLS,
      startsAt: kst('1999-12-31T10:00:00'),
      opensAt: kst('1999-12-01T10:00:00'),
      bookingClosesAt: kst('1999-12-31T09:30:00'),
      cancelClosesAt: kst('1999-12-31T09:00:00'),
      remindAt: kst('1999-12-31T09:00:00'),
    }
    const past = { ...old, endsAt: kst('1999-12-31T10:50:00') }
    for (const cls of [old, past]) expect(problems({ title: 'ㄱ' }, cls)).toEqual({})
    expect(problems({ startDate: '1999-12-30' }, old)).toEqual({ startDate: YEAR })
    expect(problems({ endDate: '1999-12-30' }, past)).toEqual({ endDate: YEAR })
    expect(problems({ endTime: '09:50' }, past)).toEqual({ endTime: '종료 시각은 시작 시각보다 뒤여야 해요.' })
    // 길이를 세지 않으므로 시작을 옮겨도 종료를 채우지 않는다.
    expect(edit([{ startDate: '2027-01-13' }], old)).toMatchObject({ endDate: '2027-01-14', endTime: '10:50' })
    // 채운다고 말하지도 않는다.
    for (const cls of [old, past]) expect(applyChanges({}, cls).fill.endKept).toBe(true)
  })

  test('바꾸지 않은 옛 제목과 강사는 막지 않는다', () => {
    const old = { ...CLS, title: '', instructorName: '가'.repeat(60) }
    expect(problems({ description: 'ㄱ' }, old)).toEqual({})
    expect(problems({ title: ' ' }, old)).toEqual({ title: '제목을 입력해 주세요.' })
  })
})

describe('잠금과 새로 읽은 값', () => {
  test('시작이 틀린 채 새로 읽어도 종료와 네 시각이 그 연도로 옮겨지지 않는다', () => {
    /** 시작 연도를 27로 친 채 now를 새로 읽고 연도를 바로잡는다. */
    const reread = (steps: Partial<ClassEditForm>[], now: AdminClass) => {
      let [form, fill] = [classEditForm(CLS), applyChanges({}, CLS).fill]
      for (const step of [...steps, { startDate: '0027-01-14' }]) {
        form = { ...form, ...step }
        fill = followEdit(form, Object.keys(step)[0] as keyof ClassEditForm, CLS, fill).fill
      }
      const read = applyChanges(changesOf(form, CLS), now, fill)
      const right = { ...read.form, startDate: '2027-01-14' }
      return { read: read.form, right: { ...right, ...followEdit(right, 'startDate', now, read.fill).set } }
    }
    const now = { ...CLS, startsAt: kst('2027-01-14T12:00:00'), endsAt: kst('2027-01-14T13:30:00') }
    const { read, right } = reread([], now)
    expect(read).toEqual({ ...classEditForm(now), startDate: '0027-01-14' })
    expect(right).toEqual(classEditForm(now))
    // 종료를 고쳐 정한 길이는 새로 읽어도 이어진다.
    expect(reread([{ endTime: '11:30' }], { ...CLS, title: 'ㄱ' }).right).toMatchObject({ endDate: '2027-01-14', endTime: '11:30' })
  })

  test('시작이 틀린 동안 종료를 직접 고쳤으면 새로 읽어도 그것을 잊지 않는다', () => {
    let form: ClassEditForm = { ...classEditForm(CLS), startDate: '0027-01-15' }
    let { fill } = followEdit(form, 'startDate', CLS, applyChanges({}, CLS).fill)
    form = { ...form, endDate: '2027-01-15', endTime: '12:30' }
    fill = followEdit(form, 'endTime', CLS, fill).fill
    expect(fill.endKept).toBe(true)
    const now = { ...CLS, title: 'ㄱ' }
    const read = applyChanges(changesOf(form, CLS), now, fill)
    expect(read.fill.endKept).toBe(true)
    const right = { ...read.form, startDate: '2027-01-15' }
    expect({ ...right, ...followEdit(right, 'startDate', now, read.fill).set }).toMatchObject({ endDate: '2027-01-15', endTime: '12:30' })
    // 고친 시각을 버렸으면(예약이 생겨 잠김) 기억할 것도 없다.
    expect(applyChanges(changesOf(form, CLS), { ...now, confirmedCount: 1 }, fill).fill.endKept).toBe(false)
  })

  test('종료를 직접 고친 것을 안다. 시작을 옮겨 종료를 다시 채우면 잊고, 새로 읽거나 돌아온 화면에서는 잇는다', () => {
    const typedAfter = (steps: Partial<ClassEditForm>[]) => {
      let { form, fill } = applyChanges({}, CLS)
      for (const step of steps) {
        form = { ...form, ...step }
        const next = followEdit(form, Object.keys(step)[0] as keyof ClassEditForm, CLS, fill)
        fill = next.fill
        form = { ...form, ...next.set }
      }
      return { form, fill }
    }
    const [move, end] = [{ startDate: '2027-01-15' }, { endTime: '12:00' }]
    expect(typedAfter([move]).fill.endTyped).toBe(false)
    expect(typedAfter([move, end]).fill.endTyped).toBe(true)
    expect(typedAfter([move, end, { title: 'ㄱ' }]).fill.endTyped).toBe(true)
    expect(typedAfter([move, end, { startTime: '11:00' }]).fill.endTyped).toBe(false)
    expect(typedAfter([end, move]).fill.endTyped).toBe(false)
    // 종료를 비워 길이를 모르는 때도 직접 고친 것이다.
    expect(typedAfter([move, { endTime: '' }]).fill.endTyped).toBe(true)

    const { form, fill } = typedAfter([move, end])
    const changes = changesOf(form, CLS)
    expect(applyChanges(changes, { ...CLS, title: 'ㄱ' }, fill).fill.endTyped).toBe(true)
    expect(applyChanges(changes, CLS, { endTyped: true }).fill.endTyped).toBe(true)
    // 고친 시각을 버렸으면(예약이 생겨 잠김) 직접 고친 종료도 없다.
    expect(applyChanges(changes, { ...CLS, confirmedCount: 1 }, fill).fill.endTyped).toBe(false)
  })

  test('예약이나 대기가 하나라도 있으면 잠긴다. 폐강이 종료보다 먼저다', () => {
    expect([isReserved(CLS), isReserved({ ...CLS, confirmedCount: 1 }), isReserved({ ...CLS, waitingCount: 1 })]).toEqual([false, true, true])
    expect(overOf(CLS, kst('2027-01-14T10:49:59'))).toBeNull()
    expect(overOf(CLS, CLS.endsAt)).toBe('ended')
    expect(overOf({ ...CLS, cancelledAt: CLS.opensAt }, CLS.endsAt)).toBe('closed')
  })

  test('예약이 생기면 제목, 설명, 강사, 노출로 바꾸기만 남는다', () => {
    const changes = { title: 'ㄱ', instructorName: 'ㄴ', classTypeId: 'type-pilates', startTime: '11:00', remindAt: '2027-01-14T07:00' }
    const reserved = { ...CLS, confirmedCount: 1 }
    expect(patchOf(applyChanges({ ...changes, visibility: 'shown' }, reserved).form, reserved)).toEqual({
      title: 'ㄱ', instructorName: 'ㄴ', isVisible: true,
    })
    const shown = { ...reserved, isVisible: true }
    expect(patchOf(applyChanges({ title: 'ㄱ', visibility: 'hidden' }, shown).form, shown)).toEqual({ title: 'ㄱ' })
  })

  test('고치지 않은 칸은 새 값이 되고, 고친 것과 같아졌으면 보낼 것이 없다', () => {
    const now = { ...CLS, instructorName: '이예시', title: 'ㄱ' }
    const { form } = applyChanges({ title: 'ㄱ' }, now)
    expect(form.instructorName).toBe('이예시')
    expect(patchOf(form, now)).toEqual({})
  })
})

describe('확인창', () => {
  test('시각을 바꾸거나 미노출로 바꿀 때만 뜬다', () => {
    const asks = (steps: Partial<ClassEditForm>[], cls = CLS) => needsAsk(bodyOf(steps, cls))
    expect(asks([{ title: 'ㄱ', classTypeId: 'type-pilates', visibility: 'shown' }])).toBe(false)
    for (const step of [{ startTime: '11:00' }, { endTime: '11:00' }, { opensAt: '2027-01-08T10:00' }]) expect(asks([step])).toBe(true)
    expect(asks([{ visibility: 'hidden' }], { ...CLS, isVisible: true })).toBe(true)
  })

  test('시작을 옮기면 일시와 네 시각의 앞뒤, 함께 저장할 것을 보인다', () => {
    const patch = bodyOf([{ startDate: '2027-01-15', startTime: '11:00', title: 'ㄱ', instructorName: 'ㄴ' }])
    expect(changeFacts(patch, CLS)).toEqual([
      { name: '수업', lines: ['강사 연습 수업'] },
      { name: '일시', lines: ['2027-01-14(목) 10:00 ~ 10:50', '→ 2027-01-15(금) 11:00 ~ 11:50'] },
      { name: '예약 오픈', lines: ['2027-01-07(목) 10:00', '→ 2027-01-08(금) 11:00'] },
      { name: '예약 마감', lines: ['2027-01-14(목) 09:30', '→ 2027-01-15(금) 10:30'] },
      { name: '취소 마감', lines: ['2027-01-14(목) 09:00', '→ 2027-01-15(금) 10:00'] },
      { name: '시작 전 알림', lines: ['2027-01-14(목) 08:00', '→ 2027-01-15(금) 09:00'] },
      { name: '함께 저장', lines: ['제목, 강사'] },
    ])
  })

  test('바꾼 것만 보인다. 자정을 넘으면 종료에도 날짜를 적는다', () => {
    expect(changeFacts(bodyOf([{ remindAt: '2027-01-14T07:00' }]), CLS).map(({ name }) => name)).toEqual(['수업', '시작 전 알림'])
    expect(changeFacts(bodyOf([{ endDate: '2027-01-15', endTime: '00:10' }]), CLS)[1]!.lines[1]).toBe(
      '→ 2027-01-14(목) 10:00 ~ 2027-01-15(금) 00:10',
    )
    const shown = { ...CLS, isVisible: true }
    const hide = bodyOf([{ visibility: 'hidden' }], shown)
    expect(changeFacts(hide, shown)[1]).toEqual({ name: '노출', lines: ['노출', '→ 미노출'] })
  })

  test('저장한 뒤 미노출이면 회원 앱에 바뀐 내용이 보인다고 하지 않는다', () => {
    const [quiet, seen] = ['회원에게 수정 알림은 가지 않아요.', '회원에게 수정 알림은 가지 않아요. 회원 앱에는 바뀐 내용이 보여요.']
    const shown = { ...CLS, isVisible: true }
    expect(changeEffects({ title: 'ㄱ' }, CLS)).toEqual([quiet])
    expect(changeEffects({ title: 'ㄱ' }, shown)).toEqual([seen])
    expect(changeEffects({ isVisible: true }, CLS)).toEqual([seen])
    expect(changeEffects({ isVisible: false }, shown)).toEqual(['회원 앱의 수업 목록에서 사라져요.', quiet])
  })

  test('바꾼 시각으로 24시간을 넘으면 알린다. 원래 긴 수업의 다른 칸을 고칠 때는 말하지 않는다', () => {
    const long = (steps: Partial<ClassEditForm>[], cls = CLS) => isLongAfter(bodyOf(steps, cls), cls)
    expect(long([{ endDate: '2027-01-15', endTime: '10:00' }])).toBe(false)
    expect(long([{ endDate: '2027-01-15', endTime: '10:01' }])).toBe(true)
    // 시작 연도를 2026으로 친 채 종료를 적고 시작을 바로잡은 때
    const slip = [{ startDate: '2026-01-15' }, { endDate: '2027-01-15', endTime: '12:30' }, { startDate: '2027-01-15' }]
    expect(edit(slip)).toMatchObject({ endDate: '2028-01-15' })
    expect(long(slip)).toBe(true)
    const days = { ...CLS, isVisible: true, endsAt: kst('2027-01-16T10:50:00') }
    expect(long([{ visibility: 'hidden' }], days)).toBe(false)
    expect(long([{ startTime: '11:00' }], days)).toBe(true)
  })

  test('이상한 연도의 시각도 예외 없이 보인다', () => {
    expect(changeFacts({ startsAt: sent('0027-01-14T10:00:00') }, CLS)[1]!.lines[1]).toMatch(/^→ 0027-01-14\(.\) /)
    expect(changeFacts({ remindAt: sent('0027-01-14T08:00:00') }, CLS)[1]!.lines[1]).toMatch(/^→ 0027-01-14\(.\) /)
  })

  test('지난 시각은 종료, 시작의 차례로 알린다', () => {
    const now = Date.parse(kst('2027-01-14T10:20:00'))
    const past = (steps: Partial<ClassEditForm>[]) => pastOf(bodyOf(steps), CLS, now)
    expect([past([{ startTime: '09:00' }]), past([{ startTime: '10:10' }]), past([{ startTime: '11:00' }])]).toEqual(['end', 'start', null])
    expect([past([{ endTime: '10:20' }]), past([{ endTime: '10:30' }]), past([{ title: 'ㄱ' }])]).toEqual(['end', null, null])
  })
})
