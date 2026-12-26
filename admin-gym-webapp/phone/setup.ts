import { X509Certificate } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { homedir, hostname, networkInterfaces, type NetworkInterfaceInfo } from 'node:os'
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

// 가상 장치와 VPN은 이름이나 MAC 주소로 알아본다. Hyper-V와 WSL은 이름이 아니라 MAC으로 가른다. Hyper-V로
// 공유기에 이은 PC는 진짜 주소도 vEthernet이라는 이름에 있고, 그때의 MAC은 진짜 랜카드의 것이다.
// 회사 VPN 셋은 Windows에서 이름이 "이더넷 2"처럼만 보여 문서에 적힌 MAC으로 가른다. 차례로 Cisco(끝이 78~7A:00),
// FortiClient, GlobalProtect다. Cisco의 값은 Cisco가 아니라 Fortinet과 Palo Alto의 문서에서 왔다.
const VIRTUAL_NAME = /vpn|tap|tun|wireguard|tailscale|zerotier|hamachi|warp|virtualbox|vmware|docker/i
const VIRTUAL_MAC = /^(00:00:00:00:00:00|00:ff:|00:15:5d:|00:50:56:|0a:00:27:|00:05:9a:3c:7[89a]:00|00:09:0f:|02:50:41:00:)/

/**
 * 아이폰이 닿을 PC의 주소를 고른다. 진짜 랜카드의 주소가 먼저이고, 여럿이면 인터넷으로 나가는 길의 것이다.
 * 가상 장치나 VPN으로 보이는 주소는 나가는 길이면서 다른 주소가 없을 때만 쓴다.
 */
export function chooseIp(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>, outgoing: string | null) {
  const found = Object.entries(interfaces).flatMap(([name, infos = []]) =>
    infos
      .filter((info) => info.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(info.address))
      .map((info) => ({ name, address: info.address, virtual: VIRTUAL_NAME.test(name) || VIRTUAL_MAC.test(info.mac) })),
  )
  const real = found.filter((one) => !one.virtual)
  const chosen = real.find((one) => one.address === outgoing) ?? real[0] ?? found.find((one) => one.address === outgoing)
  if (!chosen) throw new Problem('집 공유기에서 받은 주소를 찾지 못했어요. PC가 공유기에 이어져 있는지 보고, VPN을 켰다면 끄고 다시 해 주세요.')

  const why = chosen.virtual
    ? 'VPN이나 가상 장치의 주소로 보이지만 다른 주소가 없어서 골랐어요. 아이폰에서 안 열리면 VPN을 끄고 다시 해 주세요.'
    : chosen.address === outgoing
      ? 'PC가 인터넷에 쓰는 주소라서 골랐어요.'
      : outgoing === null
        ? 'PC가 인터넷에 이어져 있지 않아 랜카드의 주소를 골랐어요.'
        : 'PC가 인터넷에 쓰는 길이 VPN이나 가상 장치로 보여서, 랜카드의 주소를 골랐어요. 아이폰에서 안 열리면 VPN을 끄고 다시 해 주세요.'
  return { ip: chosen.address, note: `PC의 주소: ${chosen.address} (${chosen.name})\n${why}` }
}

/** 이 PC의 주소와 그것을 고른 까닭. 나가는 길을 알려고 연결할 곳만 정하고 아무것도 보내지 않는다. */
export async function localIp() {
  const socket = createSocket('udp4')
  let outgoing: string | null = null
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once('error', reject)
      socket.connect(53, '192.0.2.1', resolve)
    })
    outgoing = socket.address().address
  } catch {
    // 나가는 길이 없다. 랜카드의 주소가 있으면 그것을 쓴다.
  } finally {
    socket.close()
  }
  return chooseIp(networkInterfaces(), outgoing)
}

/** 포트를 열지 못한 까닭에 맞는 말. 모르는 까닭은 오류의 이름을 그대로 보인다. */
export function portProblem(error: NodeJS.ErrnoException, port: number, command: string) {
  // Vite는 이미 쓰는 포트를 이름 없는 오류로 알린다.
  const code = error.code ?? (error.message.includes('already in use') ? 'EADDRINUSE' : error.message)
  const why =
    code === 'EADDRINUSE'
      ? `이미 쓰고 있어요. 먼저 켠 ${command} 창이 있으면 끄고 다시 해 주세요.`
      : code === 'EACCES'
        ? 'Windows가 쓰지 못하게 막았어요. PC를 껐다 켠 뒤 다시 해 주세요.'
        : code === 'EADDRNOTAVAIL'
          ? '그사이 PC의 주소가 바뀌었어요. 와이파이나 랜선이 이어져 있는지 보고 다시 해 주세요.'
          : `까닭을 알 수 없어요(${code}). 이 글을 그대로 알려 주세요.`
  return new Problem(`${port}번 포트를 열지 못했어요. ${why}`)
}

const MAKE_AGAIN = 'npm run phone:cert 로 인증서를 새로 만들고, 아이폰에도 새 인증서를 넣어 주세요.'

/** 만들어 둔 인증서를 읽고 지금 쓸 수 있는지 본다. */
export function readCert(now = new Date(), dir = CERT_DIR) {
  const [root, cert, key] = [CERT_FILES.root, CERT_FILES.cert, CERT_FILES.key].map((name) => join(dir, name)) as [string, string, string]
  if (![root, cert, key].every((path) => existsSync(path))) throw new Problem(`아이폰용 인증서가 없어요. ${MAKE_AGAIN}`)
  const files = { root: readFileSync(root), cert: readFileSync(cert), key: readFileSync(key) }
  const server = new X509Certificate(files.cert)
  if (now >= new Date(server.validTo)) throw new Problem(`아이폰용 인증서의 기한이 지났어요. ${MAKE_AGAIN}`)
  return { ...files, server, rootCert: new X509Certificate(files.root) }
}

/** 인증서를 만드는 임시 폴더의 앞 이름과, 그 안에 만드는 파일. */
export const MAKING = 'making-'
const MAKING_FILES = ['root.cnf', 'server.cnf', 'root-key.pem', 'root.pem', 'server.csr', ...Object.values(CERT_FILES)]

/** 만들다가 꺼져 남은 임시 폴더를 지운다. 이름과 든 파일이 모두 우리가 만드는 것일 때만 지우고, 두고 온 폴더의 이름을 돌려준다. */
export function removeLeftovers(dir = CERT_DIR): string[] {
  const ours = new RegExp(`^${MAKING}\\w{6}$`)
  const folders = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory() && ours.test(entry.name))
  return folders.flatMap(({ name }) => {
    const path = join(dir, name)
    try {
      if (readdirSync(path).every((file) => MAKING_FILES.includes(file))) {
        rmSync(path, { recursive: true })
        return []
      }
    } catch {
      // 다른 프로그램이 열어 두었으면 두고 알린다.
    }
    return [name]
  })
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

/** 주소마다 서버에 물어본 답. 401은 받는다는 뜻이고 403은 거절이다. 숫자가 아니면 답을 받지 못한 까닭이다. */
export type Answer = { origin: string; status: number | string | undefined }

/** 아이폰에서 열 주소를 서버가 받는 것과 받지 않는 것으로 갈라 알린다. */
export function describeAnswers(answers: Answer[]) {
  const accepted = answers.filter(({ status }) => status === 401)
  const refused = answers.filter(({ status }) => status === 403)
  const unknown = answers.filter((answer) => !accepted.includes(answer) && !refused.includes(answer))
  const list = (some: Answer[]) => some.map(({ origin }) => `  ${origin}`).join('\n')
  const RESTART = '서버를 끄고, 새 PowerShell 창에 아래 줄을 모두 복사해 넣어 다시 켜 주세요. 켜지면 이 명령도 껐다가 다시 켜 확인해요.'
  return [
    accepted.length > 0 &&
      `로그인할 수 있는 주소예요. 아이폰의 Safari에서 열어 주세요.${accepted.length > 1 ? ' 위의 것이 안 열리면 아래 것으로 해요.' : ''}\n\n${list(accepted)}`,
    refused.length > 0 &&
      `서버가 아직 받지 않는 주소예요. 화면은 나와도 로그인이 안 돼요.\n\n${list(refused)}\n\n${accepted.length > 0 ? '위의 주소로 되면 그대로 두어도 돼요. 이 주소도 쓰려면 ' : ''}${RESTART}`,
    unknown.length > 0 &&
      `서버의 답을 받지 못한 주소예요(${[...new Set(unknown.map(({ status }) => status))].join(', ')}). 서버가 켜져 있는지 봐 주세요.\n\n${list(unknown)}\n\n꺼져 있으면 새 PowerShell 창에 아래 줄을 모두 복사해 넣어 켜 주세요. 켜지면 이 명령도 껐다가 다시 켜 확인해요.`,
    accepted.length === answers.length && '서버를 다시 켤 일이 있으면 새 PowerShell 창에 아래 줄을 모두 복사해 넣어요.',
  ]
    .filter(Boolean)
    .join('\n\n')
}
