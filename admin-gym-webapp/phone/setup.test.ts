import { X509Certificate } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { type NetworkInterfaceInfo, tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { API_PATHS, CERT_FILES, chooseIp, coveredHosts, describeAnswers, localName, portProblem, readCert, removeLeftovers, serverOrigins } from './setup.ts'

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

// example-pc.local과 192.168.0.10이 든 공개 인증서. 열쇠는 만들자마자 버렸다.
const CERT = `-----BEGIN CERTIFICATE-----
MIIBnDCCAUKgAwIBAgIUUm8q1gWdmuJLADM9qjAO11Y57IgwCgYIKoZIzj0EAwIw
EjEQMA4GA1UEAwwHRXhhbXBsZTAeFw0yNjEyMjYwMjU1NDZaFw0yNzAxMDkwMjU1
NDZaMBIxEDAOBgNVBAMMB0V4YW1wbGUwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNC
AAQdHHqQ03JsZWJGpmS/tFl4/jZCOBH1/k/qeTq5PnL/N9/KqoOc+mBNg2UnfbwL
hDkjesELpLhzXE3AynoXfltNo3YwdDAdBgNVHQ4EFgQUeCeYx8hxhsnULQIotd3v
3TEfRLowHwYDVR0jBBgwFoAUeCeYx8hxhsnULQIotd3v3TEfRLowDwYDVR0TAQH/
BAUwAwEB/zAhBgNVHREEGjAYghBleGFtcGxlLXBjLmxvY2FshwTAqAAKMAoGCCqG
SM49BAMCA0gAMEUCIEa84ZHACx7lwdY3KTwNA7ZEjS0xA+K+UcOYy5WDgJTCAiEA
4iphV60i9qtYM2EY20XEi53vGHyk981IazOi9Df7bO0=
-----END CERTIFICATE-----`
const EXPIRES = new Date(new X509Certificate(CERT).validTo)

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'phone-test-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

it('기한이 지난 인증서는 쓰지 않는다', () => {
  const dir = tempDir()
  for (const file of Object.values(CERT_FILES)) writeFileSync(join(dir, file), CERT)
  expect(readCert(new Date(EXPIRES.getTime() - 1000), dir).server.checkHost('example-pc.local')).toBe('example-pc.local')
  expect(() => readCert(EXPIRES, dir)).toThrow('기한이 지났어요')
})

it.each(Object.values(CERT_FILES))('파일이 하나라도 없으면 인증서를 만들라고 알린다: %s', (missing) => {
  const dir = tempDir()
  for (const file of Object.values(CERT_FILES)) if (file !== missing) writeFileSync(join(dir, file), CERT)
  expect(() => readCert(new Date(EXPIRES.getTime() - 1000), dir)).toThrow('인증서가 없어요')
})

it('인증서에 든 주소만 보인다', () => {
  const server = new X509Certificate(CERT)
  expect(coveredHosts(server, 'example-pc.local', '192.168.0.10')).toEqual(['example-pc.local', '192.168.0.10'])
  expect(coveredHosts(server, 'example-pc.local', '192.168.0.11')).toEqual(['example-pc.local'])
  expect(coveredHosts(server, 'other-pc.local', '192.168.0.10')).toEqual(['192.168.0.10'])
  expect(() => coveredHosts(server, 'other-pc.local', '192.168.0.11')).toThrow('이름과 주소가 바뀌었어요')
})

const lan = (address: string, mac = '02:11:22:33:44:55') => [{ address, mac, family: 'IPv4' } as NetworkInterfaceInfo]

it('공유기가 준 주소가 아니면 고르지 않는다', () => {
  for (const address of ['0.0.0.0', '8.8.8.8', '100.64.0.5', '169.254.1.2', '172.32.0.1', '127.0.0.1'])
    expect(() => chooseIp({ 이더넷: lan(address) }, address)).toThrow('주소를 찾지 못했어요')
  for (const address of ['10.0.0.5', '172.16.0.5', '172.31.0.5', '192.168.0.5'])
    expect(chooseIp({ 이더넷: lan(address) }, address).ip).toBe(address)
})

it('가상 장치와 VPN의 주소는 다른 주소가 없을 때만 고른다', () => {
  const real = { 'Wi-Fi': lan('192.168.0.10') }
  const vpn = { 'My VPN': lan('10.8.0.2') }
  const tunnel = { office: lan('10.9.0.2', '00:00:00:00:00:00') }
  const wsl = { 'vEthernet (WSL)': lan('172.20.0.1', '00:15:5d:00:00:01') }
  expect(chooseIp({ ...vpn, ...wsl, ...real }, '10.8.0.2')).toMatchObject({ ip: '192.168.0.10', note: expect.stringContaining('VPN을 끄고') })
  expect(chooseIp({ ...tunnel, ...real }, '10.9.0.2').ip).toBe('192.168.0.10')
  expect(chooseIp({ ...wsl, ...real }, null)).toMatchObject({ ip: '192.168.0.10', note: expect.stringContaining('인터넷에 이어져 있지 않아') })
  expect(chooseIp({ ...wsl, ...vpn }, '10.8.0.2')).toMatchObject({ ip: '10.8.0.2', note: expect.stringContaining('VPN을 끄고') })
  expect(() => chooseIp(wsl, null)).toThrow('주소를 찾지 못했어요')
  // 랜카드가 여럿이면 인터넷에 쓰는 것을 고른다. Hyper-V로 공유기에 이은 PC의 이름은 vEthernet이다.
  expect(chooseIp({ 이더넷: lan('192.168.5.10'), 'vEthernet (External)': lan('192.168.0.10') }, '192.168.0.10').ip).toBe('192.168.0.10')
})

it.each([
  ['Cisco', '00:05:9a:3c:78:00'],
  ['Cisco', '00:05:9a:3c:7a:00'],
  ['FortiClient', '00:09:0f:aa:00:01'],
  ['GlobalProtect', '02:50:41:00:00:01'],
  ['GlobalProtect', '02:50:41:00:01:01'],
])('이름으로 알 수 없는 회사 VPN은 MAC으로 알아본다: %s %s', (_, mac) => {
  const both = { '이더넷 2': lan('10.8.0.2', mac), 이더넷: lan('192.168.0.10') }
  expect(chooseIp(both, '10.8.0.2')).toMatchObject({ ip: '192.168.0.10', note: expect.stringContaining('VPN을 끄고') })
})

it('포트를 열지 못한 까닭마다 다르게 알린다', () => {
  const problem = (code?: string, message = '') => portProblem(Object.assign(new Error(message), code && { code }), 5443, 'dev:phone').message
  expect(problem('EADDRINUSE')).toContain('먼저 켠 dev:phone 창')
  expect(problem(undefined, 'Port 5443 is already in use')).toContain('먼저 켠 dev:phone 창')
  expect(problem('EACCES')).toContain('Windows가 쓰지 못하게 막았어요')
  expect(problem('EADDRNOTAVAIL')).toContain('주소가 바뀌었어요')
  expect(problem('EOTHER')).toContain('EOTHER')
})

it('서버가 받는 주소와 거절하는 주소를 갈라 알린다', () => {
  const [name, ip] = ['https://example-pc.local:5443', 'https://192.168.0.10:5443']
  const say = (first: number | string, second: number | string) => describeAnswers([{ origin: name, status: first }, { origin: ip, status: second }])
  const [GOOD, BAD, NO_ANSWER] = ['로그인할 수 있는 주소예요', '서버가 아직 받지 않는 주소예요', '서버의 답을 받지 못한 주소예요']

  expect(say(401, 401)).toContain(GOOD)
  expect(say(401, 401)).not.toContain(BAD)
  expect(say(403, 403)).toContain(BAD)
  expect(say(403, 403)).not.toContain(GOOD)
  for (const [text, good, bad] of [[say(401, 403), name, ip], [say(403, 401), ip, name]] as const) {
    const [before, after] = text.split(BAD)
    expect(before).toContain(good)
    expect(before).not.toContain(bad)
    expect(after).toContain(bad)
    expect(after).not.toContain(good)
  }
  expect(say(500, 500)).toContain(`${NO_ANSWER}(500)`)
  expect(say(500, 500)).not.toContain(GOOD)
})

it('만들다 만 임시 폴더만 지운다', () => {
  const dir = tempDir()
  const put = (folder: string, file: string) => {
    mkdirSync(join(dir, folder))
    writeFileSync(join(dir, folder, file), '')
  }
  put('making-aB3dE6', 'root-key.pem')
  mkdirSync(join(dir, 'making-empty1'))
  // 이름이 같아도 폴더가 아니면 우리 것이 아니다.
  writeFileSync(join(dir, 'making-a1B2c3'), '')
  put('making-photos', '사진.jpg')
  put('making-something', 'root.pem')
  put('backup', 'root.pem')
  writeFileSync(join(dir, CERT_FILES.key), '')
  expect(removeLeftovers(dir)).toEqual(['making-photos'])
  expect(readdirSync(dir).sort()).toEqual(['backup', 'making-a1B2c3', 'making-photos', 'making-something', CERT_FILES.key].sort())
  expect(existsSync(join(dir, 'making-photos', '사진.jpg'))).toBe(true)
})
