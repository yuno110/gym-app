import { expect, test } from 'vitest'
import { EMPTY, isSameNotice, noticeFacts, noticeForm, noticeInput, noticeSchema, publishEffects, remove, update } from './notice-form'

const FORM = { title: '설 연휴 안내', body: '쉬어요.\n\n고맙습니다.', pin: 'off' }
const problems = (form: typeof EMPTY) => {
  const { error } = noticeSchema.safeParse(form)
  return Object.fromEntries((error?.issues ?? []).map(({ path, message }) => [path.join(), message]))
}

test('비었거나 공백뿐이면 막는다', () => {
  const both = { title: '제목을 입력해 주세요.', body: '본문을 입력해 주세요.' }
  expect(problems(EMPTY)).toEqual(both)
  expect(problems({ ...EMPTY, title: ' \t　', body: ' \n\n ' })).toEqual(both)
  expect(problems(FORM)).toEqual({})
})

test('제목 100자와 본문 5,000자까지 서버처럼 코드 포인트로 세고, 앞뒤 공백과 줄바꿈도 센다', () => {
  // 앞의 이모지는 UTF-16으로 둘이지만 하나, 뒤의 가족 이모지는 하나로 보여도 다섯이다.
  for (const [letter, size] of [['가', 1], ['😀', 1], ['👨‍👩‍👧', 5], ['\n', 1]] as const) {
    const fill = (max: number) => '가' + letter.repeat((max - 1) / size) + '나'.repeat((max - 1) % size)
    expect(problems({ ...FORM, body: fill(5000) }), letter).toEqual({})
    expect(problems({ ...FORM, body: `${fill(5000)} ` }), letter).toEqual({ body: '본문은 5,000자까지 적을 수 있어요.' })
  }
  expect(problems({ ...FORM, title: '😀'.repeat(100) })).toEqual({})
  expect(problems({ ...FORM, title: ` ${'😀'.repeat(100)}` })).toEqual({ title: '제목은 100자까지 적을 수 있어요.' })
})

test('앞뒤 공백과 줄바꿈까지 적은 그대로 보낸다', () => {
  const form = { title: '  앞뒤 ', body: '\n<b>굵게</b>\n ', pin: 'on' }
  expect(noticeInput(form)).toEqual({ title: '  앞뒤 ', body: '\n<b>굵게</b>\n ', isPinned: true })
  expect(noticeInput(FORM).isPinned).toBe(false)
})

test('확인창에는 본문의 앞 60자만 보이고 이모지를 반으로 자르지 않는다', () => {
  const bodyOf = (body: string) => noticeFacts({ ...FORM, body }).at(-1)!.lines
  expect(bodyOf('😀'.repeat(60))).toEqual(['😀'.repeat(60)])
  expect(bodyOf('😀'.repeat(61))).toEqual([`${'😀'.repeat(60)}…`])
  expect(bodyOf(`${'\n'.repeat(100)}쉬어요.\n\n- 고맙습니다.`)).toEqual(['쉬어요. - 고맙습니다.'])
  expect(noticeFacts({ ...FORM, pin: 'on' })[1]).toEqual({ name: '고정', lines: ['고정'] })
  expect(publishEffects({ ...FORM, pin: 'on' }).lines.at(-1)).toBe('회원 앱 공지사항 탭의 맨 위에 바로 보여요.')
  expect(publishEffects(FORM).lines.at(-1)).toBe('회원 앱 공지사항 탭에 바로 보여요.')
})

test('저장된 공지를 칸에 채웠다가 그대로 보내면 같은 값이고, 셋 가운데 하나만 달라도 바꾼 것이다', () => {
  const saved = { title: ' 앞 공백', body: '본문\n', isPinned: true }
  const form = noticeForm(saved)
  expect(noticeInput(form)).toEqual(saved)
  expect(isSameNotice(form, noticeForm(saved))).toBe(true)
  for (const change of [{ title: '앞 공백' }, { body: '본문' }, { pin: 'off' }]) {
    expect(isSameNotice(form, { ...form, ...change }), JSON.stringify(change)).toBe(false)
  }
})

test('수정은 바꾸지 않은 값까지 셋을, 삭제는 어느 공지인지만 적고, 둘 다 서버에 결과를 묻지 않는다', () => {
  expect(update('c1', 'n1', FORM)).toMatchObject({
    operation: 'update_announcement',
    input: { announcementId: 'n1', title: FORM.title, body: FORM.body, isPinned: false },
    confirm: 'reread',
    rereads: ['notices', 'notice'],
  })
  const notice = { announcementId: 'n1', title: '제목', body: '본문', isPinned: false, publishedAt: '2027-01-11T02:30:00Z' }
  const command = remove('c1', notice)
  expect(command).toMatchObject({ operation: 'delete_announcement', confirm: 'reread', rereads: ['notices'] })
  expect(command.input).toEqual({ announcementId: 'n1' })
})
