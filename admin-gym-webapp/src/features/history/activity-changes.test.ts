import { expect, test } from 'vitest'
import { changesOf } from './activity-changes'

const shown = (operation: string, before: unknown, after: unknown) =>
  changesOf({ operation, before, after }).map(({ name, lines }) => [name, ...lines.map((line) => line.replace(/^바꾸기 전: |^바꾼 뒤: /, ''))])

// 서버가 남기는 모양(07 12.3절)과 같다.
test.each<[string, unknown, unknown, string[][]]>([
  ['suspend_center', { centerStatus: 'active', statusVersion: 1 }, { centerStatus: 'suspended', statusVersion: 2 }, [['상태', '운영 중', '정지']]],
  ['resume_center', { centerStatus: 'suspended', statusVersion: 2 }, { centerStatus: 'active', statusVersion: 3 }, [['상태', '정지', '운영 중']]],
  ['reset_head', { passwordChangeRequired: false, version: 1 }, { passwordChangeRequired: true, version: 2 }, [['다음 로그인 때 비밀번호 변경', '필요 없음', '필요']]],
  ['reset_coach', { passwordChangeRequired: true, version: 1 }, { passwordChangeRequired: true, version: 2 }, [['다음 로그인 때 비밀번호 변경', '필요', '필요']]],
  ['replace_coach_permissions', { permissions: [], version: 1 }, { permissions: ['notice_read', 'schedule_read'], version: 2 }, [['권한', '없음', '수업 일정 조회, 공지 조회']]],
  ['reactivate_coach', { permissions: ['schedule_read'], version: 1 }, { permissions: ['member_read'], version: 2 }, [['권한', '수업 일정 조회', '회원 조회']]],
  ['deactivate_coach', { active: true, version: 1 }, { active: false, version: 2 }, [['상태', '활성', '비활성']]],
  ['admin_disconnect', { status: 'active' }, { status: 'disconnected' }, [['상태', '등록됨', '연결 끊김']]],
  ['revoke_pass', { remainingUses: 7, revokedAt: null }, { remainingUses: 0, revokedAt: '2027-01-12T01:05:00.123456Z' }, [['회수 시각', '없음', '2027-01-12 10:05'], ['남은 횟수', '7회', '0회']]],
  ['revoke_pass', { remainingUses: null, revokedAt: null }, { remainingUses: null, revokedAt: '2027-01-11T15:00:00Z' }, [['회수 시각', '없음', '2027-01-12 00:00'], ['남은 횟수', '무제한', '무제한']]],
  ['change_pass_end', { endsOn: '2027-01-31' }, { endsOn: '2027-02-28' }, [['종료일', '2027-01-31', '2027-02-28']]],
  ['adjust_uses', { remainingUses: 3, totalUses: 10 }, { remainingUses: 1003, totalUses: 1010 }, [['총 횟수', '10회', '1,010회'], ['남은 횟수', '3회', '1,003회']]],
  ['admin_cancel_booking', { remainingUses: 3, status: 'confirmed' }, { remainingUses: 4, status: 'cancelled' }, [['상태', '예약', '취소됨'], ['남은 횟수', '3회', '4회']]],
  ['admin_cancel_booking', { remainingUses: null, status: 'confirmed' }, { remainingUses: null, status: 'cancelled' }, [['상태', '예약', '취소됨']]],
  ['set_attendance', { attendance: 'absent' }, { attendance: 'present' }, [['출석', '결석', '출석']]],
  ['cancel_class', { cancelledAt: null, confirmedCount: 8, waitingCount: 2 }, { cancelledAt: '2027-01-11T07:30:00Z', confirmedCount: 0, waitingCount: 0 }, [['상태', '개설됨', '폐강'], ['확정 예약', '8명', '0명'], ['대기', '2명', '0명']]],
])('%s의 전후 값은 모두 사람이 읽는 말이다', (operation, before, after, expected) => {
  expect(shown(operation, before, after)).toEqual(expected)
})

test('전후 값이 없으면 아무것도 보이지 않는다', () => {
  for (const nothing of [undefined, null, {}, [], 'active', 3]) expect(shown('update_class', nothing, nothing), String(nothing)).toEqual([])
})

const MORE = ['그 밖의 값', '여기에 보이지 못한 값이 더 있어요.']

test('모르는 키는 이름과 값을 보이지 않고 더 있다고만 한 번 알린다', () => {
  expect(shown('cancel_class', { phone: '01000000000', a: 1 }, { phone: null, cancelledAt: '2027-01-11T07:30:00Z' })).toEqual([
    ['상태', '확인할 수 없음', '폐강'],
    MORE,
  ])
  expect(shown('merge_center', { __proto__: null, toString: 'x' }, {})).toEqual([MORE])
})

test('모르는 값, null, 틀린 모양은 서버의 값 대신 확인할 수 없다고 한다', () => {
  const unknown = ['확인할 수 없음', '확인할 수 없음']
  for (const [key, name] of [
    ['centerStatus', '상태'], ['active', '상태'], ['status', '상태'], ['cancelledAt', '상태'], ['revokedAt', '회수 시각'], ['endsOn', '종료일'],
    ['totalUses', '총 횟수'], ['remainingUses', '남은 횟수'], ['confirmedCount', '확정 예약'], ['waitingCount', '대기'],
    ['attendance', '출석'], ['passwordChangeRequired', '다음 로그인 때 비밀번호 변경'], ['permissions', '권한'],
  ]) {
    expect(shown('x', { [key!]: 'merged_v2' }, { [key!]: { deep: 1 } }), key).toEqual([[name, ...unknown]])
  }
  expect(shown('x', { endsOn: null, totalUses: null, attendance: null }, {})).toEqual([
    ['종료일', ...unknown], ['총 횟수', ...unknown], ['출석', ...unknown],
  ])
  expect(shown('x', { permissions: ['schedule_read', 'fly'] }, { permissions: ['fly'] })).toEqual([['권한', '수업 일정 조회, 확인할 수 없음', '확인할 수 없음']])
})
