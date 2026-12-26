import { expect, test } from 'vitest'
import type { Activity } from '../../../../contracts/generated/admin/types.gen.js'
import { actorDetail, actorLine, OPERATION_GROUPS, operationName, OPERATIONS, targetName } from './operations'

test('행위 36개를 여덟 묶음으로 모두 고를 수 있고, 이름이 겹치지 않는다', () => {
  const options = OPERATION_GROUPS.flatMap(({ options }) => options)
  expect(options).toHaveLength(36)
  expect(options.map(({ id }) => id).toSorted()).toEqual(Object.keys(OPERATIONS).toSorted())
  expect(new Set(options.map(({ name }) => name)).size).toBe(36)
  expect(OPERATION_GROUPS.map(({ name, options }) => [name, options.length])).toEqual([
    ['센터', 5], ['직원 계정', 7], ['신청·회원', 3], ['수업', 5], ['수강권·홀딩', 6], ['예약·출석', 4], ['공지', 3], ['수업 템플릿', 3],
  ])
  for (const { name } of options) expect(name).not.toMatch(/[a-z_]/i)
})

test('다섯은 서버 행위표의 이름 대신 화면의 버튼과 같은 말을 쓴다', () => {
  expect(['publish_announcement', 'issue_coach', 'issue_head', 'create_class_type', 'set_attendance'].map(operationName)).toEqual([
    '공지 게시', '코치 계정 생성', '최고 관리자 계정 생성', '수업 종류 만들기', '출석 체크·정정',
  ])
})

test('모르는 행위와 대상은 서버의 값을 보이지 않는다', () => {
  for (const name of ['merge_center', 'toString', '__proto__', '', null as unknown as string]) {
    expect(operationName(name), name).toBe('이름을 확인하지 못한 일')
    expect(targetName(name), name).toBe('확인할 수 없음')
  }
})

test('처리자: 앱 관리자는 역할만, 직원은 아이디다. 아이디가 없으면 역할만 남는다', () => {
  const by = (actorRole: string | null, actorLoginId?: string) => ({ actorRole, actorLoginId }) as unknown as Activity
  expect([actorLine(by('app_admin')), actorDetail(by('app_admin'))]).toEqual(['앱 관리자', '앱 관리자'])
  // 앱 관리자의 아이디는 오지 않는 값이다. 와도 보이지 않는다.
  expect([actorLine(by('app_admin', 'example-admin')), actorDetail(by('app_admin', 'example-admin'))]).toEqual(['앱 관리자', '앱 관리자'])
  expect([actorLine(by('head', 'example-head')), actorDetail(by('head', 'example-head'))]).toEqual(['example-head', '최고 관리자 example-head'])
  expect([actorLine(by('coach')), actorDetail(by('coach'))]).toEqual(['코치', '코치'])
  expect([actorLine(by(null)), actorDetail(by(null))]).toEqual(['확인할 수 없음', '확인할 수 없음'])
  expect([actorLine(by('owner', 'example-owner')), actorDetail(by('owner', 'example-owner'))]).toEqual(['example-owner', 'example-owner'])
})
