import { expect, test } from 'vitest'
import { commandWords } from './command-words'

test('동작의 이름으로 버튼과 안내의 말을 만든다', () => {
  expect(commandWords('등록')).toEqual({
    run: '등록',
    running: '등록하는 중',
    notDone: '등록하지 않았어요.',
    unknown: '등록됐는지 확인하지 못했어요',
    doNotRepeat: '다시 등록하지 마세요.',
    doAgain: '다시 등록해 주세요.',
  })
  expect(commandWords('승인', { run: '이어서 승인' })).toMatchObject({ run: '이어서 승인', running: '승인하는 중' })
})
