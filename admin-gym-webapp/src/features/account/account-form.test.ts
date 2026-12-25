import { describe, expect, it } from 'vitest'
import { nowSchema, passwordChangeSchema, toChangeRequests, toConfirmRequest, type PasswordChange } from './account-form'

const GOOD: PasswordChange = { now: 'Example!11', next: 'Example!22', again: 'Example!22' }
const problems = (change: Partial<PasswordChange>) =>
  passwordChangeSchema.safeParse({ ...GOOD, ...change }).error?.issues.map(({ path, message }) => [path[0], message]) ?? []

describe('비밀번호 변경의 고칠 곳', () => {
  it.each([
    ['맞음', {}, []],
    ['다 비움', { now: '', next: '', again: '' }, [
      ['now', '지금 비밀번호를 입력해 주세요.'],
      ['next', '새 비밀번호를 입력해 주세요.'],
      ['again', '새 비밀번호를 한 번 더 입력해 주세요.'],
    ]],
    ['규칙에 맞지 않음', { next: 'example', again: 'exampl' }, [
      ['next', '비밀번호 규칙에 맞지 않아요.'],
      ['again', '새 비밀번호와 달라요.'],
    ]],
    ['너무 긺', { next: `Aa1!${'가'.repeat(23)}`, again: `Aa1!${'가'.repeat(23)}` }, [
      ['next', '비밀번호가 너무 길어요. 더 짧게 정해 주세요.'],
    ]],
    ['지금 것과 같음', { next: GOOD.now, again: GOOD.now }, [['next', '지금 비밀번호와 다르게 정해 주세요.']]],
    // 오래된 비밀번호는 규칙에 맞지 않을 수도 있다. 한 칸에 말은 하나다.
    ['규칙에 맞지 않는 지금 것과 같음', { now: 'example', next: 'example', again: 'example' }, [
      ['next', '비밀번호 규칙에 맞지 않아요.'],
    ]],
  ] as const)('%s', (_, change, expected) => {
    expect(problems(change)).toEqual(expected)
  })

  it('본인 확인은 비었는지만 본다', () => {
    expect(nowSchema.safeParse({ now: ' ' }).success).toBe(true)
    expect(nowSchema.safeParse({ now: '' }).success).toBe(false)
  })
})

describe('보내는 값', () => {
  it('지금 비밀번호와 새 비밀번호를 따로 보내고 확인 칸은 보내지 않는다', () => {
    expect(toChangeRequests(GOOD)).toEqual({ check: { password: 'Example!11' }, change: { password: 'Example!22' } })
  })

  it('번호 확인에는 받은 후보와 그때의 버전을 함께 보낸다', () => {
    expect(toConfirmRequest({ replacementId: 'r1', version: 3 }, '000123')).toEqual({
      replacementId: 'r1',
      expectedVersion: 3,
      code: '000123',
    })
  })
})
