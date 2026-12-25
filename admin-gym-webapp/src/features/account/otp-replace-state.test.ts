import { describe, expect, it } from 'vitest'
import type { OtpStatus } from '../../../../contracts/generated/admin/types.gen.js'
import { judge } from './otp-replace-state'

const OURS = { replacementId: 'r1', version: 3 }
const status = (state: OtpStatus['state'], version = 3, replacementId: string | null = 'r1'): OtpStatus => ({
  registered: true,
  version,
  replacementId,
  state,
  expiresAt: null,
})

describe('확인의 답을 잃은 뒤의 판정', () => {
  it.each([
    ['같은 후보가 완료되고 버전이 하나 올랐으면 바뀐 것이다', status('completed', 4), 'done'],
    ['같은 후보가 완료됐지만 버전이 둘 올랐으면 그 뒤에 또 바뀐 것이라 모른다', status('completed', 5), 'unknown'],
    ['같은 후보가 완료됐다는데 버전이 그대로면 믿지 않는다', status('completed', 3), 'unknown'],
    ['같은 후보가 아직이면 바뀌지 않았다', status('pending'), 'pending'],
    ['같은 후보가 취소됐으면 새로 시작할 수 있다', status('cancelled'), 'restart'],
    ['같은 후보가 만료됐으면 새로 시작할 수 있다', status('expired'), 'restart'],
    ['다른 후보가 완료되고 버전이 하나 올랐어도 이 후보의 결과가 아니다', status('completed', 4, 'r2'), 'unknown'],
    ['다른 창이 새 후보를 만들었으면 이 후보가 어떻게 됐는지 모른다', status('pending', 3, 'r2'), 'unknown'],
    ['다른 후보가 취소됐어도 모른다', status('cancelled', 3, 'r2'), 'unknown'],
    ['교체한 적이 없다고 하면 모른다', status('none', 3, null), 'unknown'],
    ['서버에서 초기화해 등록이 없으면 모른다', { ...status('none', 5, null), registered: false }, 'unknown'],
    ['상태도 읽지 못했으면 모른다', null, 'unknown'],
  ] as const)('%s', (_, read, verdict) => {
    expect(judge(OURS, read)).toBe(verdict)
  })
})

describe('서버가 확인을 STATE_CHANGED로 거절한 뒤의 판정', () => {
  it.each([
    ['이미 완료된 후보면 바뀐 것이다', status('completed', 4), 'done'],
    ['완료됐지만 버전이 둘 올랐으면 모른다', status('completed', 5), 'unknown'],
    ['만료됐으면 새로 시작한다', status('expired'), 'restart'],
    ['취소됐으면 새로 시작한다', status('cancelled'), 'restart'],
    ['다른 창이 새 후보를 만들었으면 이 QR로는 바꿀 수 없다', status('pending', 3, 'r2'), 'restart'],
    ['등록 버전이 바뀌어 거절됐으면 후보가 남아 있어도 새로 시작한다', status('pending', 4), 'restart'],
    ['상태를 읽지 못했으면 모른다', null, 'unknown'],
  ] as const)('%s', (_, read, verdict) => {
    expect(judge(OURS, read, true)).toBe(verdict)
  })
})
