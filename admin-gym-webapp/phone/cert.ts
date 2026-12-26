import { execFileSync } from 'node:child_process'
import { randomBytes, X509Certificate } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CERT_DIR, CERT_FILES, localIp, localName, MAKING, removeLeftovers, run } from './setup.ts'

// npm run phone:cert. 아이폰이 믿을 확인용 루트 인증서와, 그것으로 서명한 이 PC의 인증서를 만든다.
// PC의 인증서 저장소에는 넣지 않는다.

/** 끝난 뒤 지우는 것을 잊어도 곧 쓸 수 없게 짧게 둔다. */
const DAYS = 14

/** Git for Windows에 든 openssl을 쓴다. 없으면 명령 경로의 것을 쓴다. */
function findOpenssl() {
  try {
    const gitCore = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim()
    const bundled = resolve(gitCore, '../../bin/openssl.exe')
    if (existsSync(bundled)) return bundled
  } catch {
    // git이 없으면 명령 경로의 openssl을 찾는다.
  }
  return 'openssl'
}

const rootConfig = () => `
[req]
prompt = no
distinguished_name = name
x509_extensions = root
[name]
CN = Gym App Phone Check ${new Date().toISOString().slice(0, 10)}
[root]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign
subjectKeyIdentifier = hash
`

const serverConfig = (name: string | null, ip: string) => `
[req]
prompt = no
distinguished_name = name
[name]
CN = Gym App Phone Check Server
[server]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
subjectAltName = ${[...(name ? [`DNS:${name}`] : []), `IP:${ip}`].join(', ')}
`

await run(async () => {
  const name = localName()
  const { ip, note } = await localIp()
  const openssl = findOpenssl()

  mkdirSync(CERT_DIR, { recursive: true })
  const left = removeLeftovers()
  const making = mkdtempSync(join(CERT_DIR, MAKING))
  try {
    writeFileSync(join(making, 'root.cnf'), rootConfig())
    writeFileSync(join(making, 'server.cnf'), serverConfig(name, ip))
    // 루트의 열쇠가 있으면 아이폰에 어떤 사이트든 흉내 낼 수 있다. 서명하는 동안에만 두고, 그동안에도
    // 이 프로세스만 아는 암호로 잠가 둔다. 지우지 못하고 멈춰도 그 파일은 쓸 수 없다.
    const env = { ...process.env, OPENSSL_CONF: 'server.cnf', ROOT_KEY_PASS: randomBytes(32).toString('hex') }
    const call = (...args: string[]) => execFileSync(openssl, args, { cwd: making, env, stdio: 'pipe' })
    const days = ['-days', String(DAYS), '-sha256']
    call('req', '-x509', '-newkey', 'rsa:2048', ...days, '-config', 'root.cnf',
      '-passout', 'env:ROOT_KEY_PASS', '-keyout', 'root-key.pem', '-out', 'root.pem')
    call('req', '-new', '-newkey', 'rsa:2048', '-nodes', '-config', 'server.cnf',
      '-keyout', CERT_FILES.key, '-out', 'server.csr')
    call('x509', '-req', '-in', 'server.csr', ...days, '-CA', 'root.pem', '-CAkey', 'root-key.pem',
      '-passin', 'env:ROOT_KEY_PASS', '-set_serial', `0x01${randomBytes(15).toString('hex')}`,
      '-extfile', 'server.cnf', '-extensions', 'server', '-out', CERT_FILES.cert)
    call('x509', '-in', 'root.pem', '-outform', 'DER', '-out', CERT_FILES.root)
    for (const file of Object.values(CERT_FILES)) renameSync(join(making, file), join(CERT_DIR, file))
  } finally {
    rmSync(making, { recursive: true, force: true })
  }

  const root = new X509Certificate(readFileSync(join(CERT_DIR, CERT_FILES.root)))
  console.log(`
아이폰용 인증서를 만들었어요.

  둔 곳    ${CERT_DIR}
  이름     ${root.subject.replace('CN=', '')}
  기한     ${new Date(root.validTo).toLocaleString('ko-KR')}까지(${DAYS}일)

${note}

서명에 쓴 열쇠는 지웠어요. 아이폰에 넣는 파일은 ${CERT_FILES.root} 하나예요.
${CERT_FILES.key} 은 이 PC에서만 쓰는 열쇠예요. 누구에게도 보내지 마세요.

다음: npm run phone:send 로 아이폰에 옮겨요.
전에 넣은 확인용 인증서가 아이폰에 있으면 지우고 새것을 넣어 주세요.
${left.length > 0 ? `\n전에 만들다 만 폴더를 지우지 못했어요. 안을 보고 필요 없으면 지워 주세요: ${left.join(', ')}\n` : ''}`)
})
