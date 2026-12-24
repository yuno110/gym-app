import { expect, test, vi } from 'vitest'
import { commandWords } from '@/command/command-words'
import type { SuspendedCheck } from './check-suspended'
import { noticeLine, suspendedNotice } from './suspended-notice'

const again = vi.fn()
const CHANGED = { title: '그사이 수업이 바뀌었어요', text: '저장하지 않았어요.' }
const notice = (result: SuspendedCheck | 'checking' | null, { rechecking = false, noInput = false } = {}) =>
  suspendedNotice({ result, again, rechecking, blocks: false }, commandWords('저장'), CHANGED, { noInput })

test('확인하는 중과 확인 실패는 정지라고 하지 않고, 실패하면 다시 확인할 버튼을 준다', () => {
  const checking = { title: '센터 상태를 확인하고 있어요', text: '저장하지 않았어요.' }
  expect(notice('checking')).toEqual(checking)
  expect(noticeLine(notice('checking'))).toBe('센터 상태를 확인하고 있어요. 저장하지 않았어요.')
  expect(notice('checking', { rechecking: true })).toMatchObject({ ...checking, button: { busy: true } })
  expect(notice('unknown')).toEqual({
    title: '센터 상태를 확인하지 못했어요',
    text: '저장하지 않았어요. 센터 상태를 다시 확인해 주세요.',
    button: { label: '다시 확인', onPress: again, busy: false },
  })
})

test('정지됐으면 동작의 이름으로 말하고, 입력하는 화면이 아니면 입력을 말하지 않는다', () => {
  const title = '그사이 센터가 정지됐어요'
  expect(notice('suspended')).toEqual({
    title,
    text: '저장하지 않았어요. 입력한 내용은 이 화면에 그대로 있어요. 정지가 풀리면 다시 저장해 주세요.',
  })
  expect(notice('suspended', { noInput: true })).toEqual({
    title,
    text: '저장하지 않았어요. 정지가 풀리면 다시 저장해 주세요.',
  })
})

test('정지가 아닐 때만 그 화면의 까닭을 보이고, 그런 거절이 아니면 아무 말도 하지 않는다', () => {
  expect(notice('active')).toBe(CHANGED)
  expect(notice(null)).toBeUndefined()
})
