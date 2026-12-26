import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { API_PATHS, localName, serverOrigins } from './setup.ts'

const passes = (path: string) => new RegExp(API_PATHS).test(path)

it('관리자 웹이 부르는 주소는 모두 서버로 넘긴다', () => {
  const sdk = readFileSync(new URL('../../contracts/generated/admin/sdk.gen.ts', import.meta.url), 'utf8')
  const urls = [...sdk.matchAll(/url: '([^']+)'/g)].map(([, url]) => url!.replaceAll(/\{\w+\}/g, '00000000-0000-4000-8000-000000000000'))
  expect(urls.length).toBeGreaterThan(50)
  expect(urls.filter((url) => !passes(url) || !passes(`${url}?date=2027-01-12`))).toEqual([])
})

it.each([
  '/actuator/health',
  '/api/v1/auth/login',
  '/api/v1/command-results/query/more',
  '/api/v1/admin/../../../actuator/health',
  '/api/v1/admin/%2e%2e/%2e%2e/%2e%2e/actuator/health',
  '/api/v1/admin/me/..;/..;/auth/login',
  '/x/api/v1/admin/me',
])('다른 주소는 넘기지 않는다: %s', (path) => {
  expect(passes(path)).toBe(false)
})

it('PC 이름은 소문자로 쓰고, 주소로 쓸 수 없으면 쓰지 않는다', () => {
  expect(localName('EXAMPLE-PC')).toBe('example-pc.local')
  expect(localName('example.local')).toBe('example.local')
  expect(localName('내컴퓨터')).toBeNull()
  // 자바는 밑줄이 든 주소를 읽지 못해 서버가 켜지지 않는다.
  expect(localName('EXAMPLE_PC')).toBeNull()
})

it('서버에 줄 값에 평소의 PC 주소도 넣는다', () => {
  expect(serverOrigins(['example-pc.local', '192.0.2.10'])).toBe(
    'http://localhost:5173,https://example-pc.local:5443,https://192.0.2.10:5443',
  )
})
