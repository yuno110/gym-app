import { expect, test } from 'vitest'
import { commandKey, type CommandSubject } from './command-target'

const startsAt = '2027-01-10T18:00:00+09:00'
const createType = (name: string, centerId = 'c1'): CommandSubject => ({
  operation: 'create_class_type',
  centerId,
  input: { name },
})
const createClass = (title: string, at = startsAt): CommandSubject => ({
  operation: 'create_class',
  centerId: 'c1',
  input: { startsAt: at, title },
})

/** 구현계획 4.10절의 표에서 같은 대상으로 보는 것들 */
const same: [string, CommandSubject, CommandSubject][] = [
  ['수업 종류: 앞뒤 공백', createType('요가'), createType('  요가 ')],
  ['수업 개설: 제목의 앞뒤 공백', createClass('저녁 요가'), createClass(' 저녁 요가 ')],
  [
    '템플릿 등록: 이름의 앞뒤 공백',
    { operation: 'create_class_template', centerId: 'c1', input: { name: '저녁' } },
    { operation: 'create_class_template', centerId: 'c1', input: { name: '저녁 ' } },
  ],
  [
    '코치 생성: 다듬은 아이디',
    { operation: 'issue_coach', centerId: 'c1', input: { loginId: 'example-coach' } },
    { operation: 'issue_coach', centerId: 'c1', input: { loginId: ' Example-Coach ' } },
  ],
  [
    '센터 생성: 이름의 앞뒤 공백',
    { operation: 'create_center', centerId: null, input: { name: '가상 센터' } },
    { operation: 'create_center', centerId: null, input: { name: ' 가상 센터 ' } },
  ],
]

test.each(same)('같은 대상이다 — %s', (_, a, b) => {
  expect(commandKey(a)).toBe(commandKey(b))
})

/** 서로 막지 않아야 하는 것들 */
const different: [string, CommandSubject, CommandSubject][] = [
  ['종류 이름이 다름', createType('요가'), createType('필라테스')],
  ['가운데 공백이 다름', createType('그룹 수업'), createType('그룹  수업')],
  ['센터가 다름', createType('요가'), createType('요가', 'c2')],
  ['제목은 같고 시작이 다름', createClass('요가'), createClass('요가', '2027-01-10T19:00:00+09:00')],
  ['시작은 같고 제목이 다름', createClass('요가'), createClass('필라테스')],
  [
    '같은 수강권의 다른 동작',
    { operation: 'revoke_pass', centerId: 'c1', input: { passId: 'p1' } },
    { operation: 'admin_create_hold', centerId: 'c1', input: { passId: 'p1' } },
  ],
  [
    '다른 회원의 수강권 등록',
    { operation: 'issue_pass', centerId: 'c1', input: { centerMemberId: 'm1' } },
    { operation: 'issue_pass', centerId: 'c1', input: { centerMemberId: 'm2' } },
  ],
  [
    '센터의 정지와 복구',
    { operation: 'suspend_center', centerId: 'c1', input: {} },
    { operation: 'resume_center', centerId: 'c1', input: {} },
  ],
  [
    '다른 센터의 최고 관리자 발급',
    { operation: 'issue_head', centerId: 'c1', input: {} },
    { operation: 'issue_head', centerId: 'c2', input: {} },
  ],
]

test.each(different)('서로 다른 대상이다 — %s', (_, a, b) => {
  expect(commandKey(a)).not.toBe(commandKey(b))
})

/** 이미 있는 것을 바꾸는 동작은 그 대상의 ID만 본다. 함께 보내는 값이 달라도 같은 대상이다. */
test.each([
  ['approve_join', { joinRequestId: 'id' }],
  ['reject_join', { joinRequestId: 'id' }],
  ['set_attendance', { bookingId: 'id' }],
  ['admin_cancel_booking', { bookingId: 'id' }],
  ['update_class', { classId: 'id' }],
  ['cancel_class', { classId: 'id' }],
  ['update_class_template', { classTemplateId: 'id' }],
  ['delete_class_template', { classTemplateId: 'id' }],
  ['revoke_pass', { passId: 'id' }],
  ['admin_create_hold', { passId: 'id' }],
  ['issue_pass', { centerMemberId: 'id' }],
  ['replace_coach_permissions', { accountId: 'id' }],
  ['reset_coach', { accountId: 'id' }],
  ['deactivate_coach', { accountId: 'id' }],
  ['reactivate_coach', { accountId: 'id' }],
  ['reset_head', { accountId: 'id' }],
  ['update_announcement', { announcementId: 'id' }],
  ['delete_announcement', { announcementId: 'id' }],
])('%s의 대상은 그 ID다', (operation, target) => {
  const key = (extra: object) =>
    commandKey({ operation, centerId: 'c1', input: { ...target, ...extra } } as unknown as CommandSubject)
  expect(key({ reason: '사유' })).toBe(key({ reason: '다른 사유' }))
  expect(JSON.parse(key({}))).toEqual([operation, 'c1', 'id'])
})
