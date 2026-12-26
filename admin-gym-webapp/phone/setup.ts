import { X509Certificate } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { existsSync, readFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'

// 아이폰으로 보기(README)의 세 명령이 함께 쓰는 것. PC의 이름과 IP는 켤 때마다 알아내고 어디에도 적어 두지 않는다.

/** 평소의 개발 서버(5173)와 함께 켤 수 있게 다른 포트를 쓴다. */
export const PORT = 5443

/** 인증서와 열쇠를 두는 곳. 커밋될 수 없게 저장소 밖이다. */
export const CERT_DIR = join(homedir(), 'gym-local-tools', 'phone-cert')
export const CERT_FILES = { root: 'gym-phone-check.cer', cert: 'server-cert.pem', key: 'server-key.pem' }

/**
 * 서버로 넘기는 주소는 관리자 웹이 부르는 것뿐이다. 회원 앱의 API와 /actuator는 넘기지 않는다.
 * 점과 %를 받지 않아 /api/v1/admin/../ 같은 주소로 돌아 나가지 못한다.
 */
export const API_PATHS = String.raw`^/api/v1/(?:admin/[\w/-]+|command-results/query)(?:\?|$)`

/** 사용자가 고칠 수 있는 문제. 부른 곳의 줄 번호 없이 글만 보인다. */
export class Problem extends Error {}

/** 명령 하나를 돌리고, 문제가 있으면 고칠 방법을 보이고 끝낸다. */
export async function run(command: () => Promise<void>) {
  try {
    await command()
  } catch (error) {
    if (error instanceof Problem) console.error(`\n${error.message}\n`)
    else console.error(error)
    process.exit(1)
  }
}

/** 아이폰이 PC를 찾는 이름. 공유기가 IP를 바꿔도 그대로다. 주소로 쓸 수 없는 글자가 있으면 null이다. */
export function localName(name = hostname()): string | null {
  // 브라우저는 출처를 소문자로 보내고 서버는 글자 그대로 견준다.
  const lower = name.toLowerCase().replace(/\.local$/, '')
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(lower) ? `${lower}.local` : null
}

/** 인터넷으로 나가는 길의 IP. 가상 어댑터의 주소를 고르지 않는다. 연결할 곳만 정하고 아무것도 보내지 않는다. */
export async function localIp(): Promise<string> {
  const socket = createSocket('udp4')
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once('error', reject)
      socket.connect(53, '192.0.2.1', resolve)
    })
    const { address } = socket.address()
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) return address
  } catch {
    // 아래의 안내로 알린다.
  } finally {
    socket.close()
  }
  throw new Problem('집 공유기에서 받은 주소를 찾지 못했어요. PC가 공유기에 이어져 있는지 보고, VPN을 켰다면 끄고 다시 해 주세요.')
}

const MAKE_AGAIN = 'npm run phone:cert 로 인증서를 새로 만들고, 아이폰에도 새 인증서를 넣어 주세요.'

/** 만들어 둔 인증서를 읽고 지금 쓸 수 있는지 본다. */
export function readCert(now = new Date()) {
  const [root, cert, key] = [CERT_FILES.root, CERT_FILES.cert, CERT_FILES.key].map((name) => join(CERT_DIR, name)) as [string, string, string]
  if (![root, cert, key].every((path) => existsSync(path))) throw new Problem(`아이폰용 인증서가 없어요. ${MAKE_AGAIN}`)
  const files = { root: readFileSync(root), cert: readFileSync(cert), key: readFileSync(key) }
  const server = new X509Certificate(files.cert)
  if (now >= new Date(server.validTo)) throw new Problem(`아이폰용 인증서의 기한이 지났어요. ${MAKE_AGAIN}`)
  return { ...files, server, rootCert: new X509Certificate(files.root) }
}

/** 인증서에 든 주소만 남긴다. 이름이 먼저다. */
export function coveredHosts(server: X509Certificate, name: string | null, ip: string): string[] {
  const hosts = [...(name && server.checkHost(name) ? [name] : []), ...(server.checkIP(ip) ? [ip] : [])]
  if (hosts.length === 0) throw new Problem(`인증서를 만든 뒤 PC의 이름과 주소가 바뀌었어요. ${MAKE_AGAIN}`)
  return hosts
}

export const originsOf = (hosts: string[]) => hosts.map((host) => `https://${host}:${PORT}`)

/** 서버의 GYM_ADMIN_ORIGINS에 줄 값. 평소의 PC 주소도 계속 되게 함께 넣는다. */
export const serverOrigins = (hosts: string[]) => ['http://localhost:5173', ...originsOf(hosts)].join(',')
