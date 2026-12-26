import { request } from 'node:https'
import { fileURLToPath } from 'node:url'
import { build, createLogger, preview, type InlineConfig } from 'vite'
import { API_PATHS, coveredHosts, describeAnswers, localIp, localName, originsOf, PORT, portProblem, readCert, run, serverOrigins } from './setup.ts'

// npm run dev:phone. 아이폰의 Safari로 볼 수 있게 관리자 웹을 HTTPS로 연다.
// 개발 서버를 와이파이에 열면 소스 파일과 PC의 편집기를 여는 주소까지 함께 열린다. 그래서 빌드한 화면만 내보낸다.

/** 백엔드를 다른 포트로 켤 때 쓰는 환경 변수를 그대로 따른다. */
const SERVER = `http://127.0.0.1:${Number(process.env.GYM_SERVER_PORT) || 8080}`

/**
 * 연 화면을 거쳐 로그인하지 않은 갱신을 한 번 보내 본다. 출처를 받는 서버는 로그인이 없다고(401),
 * 받지 않는 서버는 출처가 틀렸다고(403) 답한다.
 */
function askServer(ip: string, host: string, origin: string, ca: string) {
  return new Promise<number | undefined>((resolve, reject) => {
    const asking = request(
      {
        host: ip,
        port: PORT,
        path: '/api/v1/admin/auth/refresh',
        method: 'POST',
        headers: { Host: `${host}:${PORT}`, Origin: origin, 'X-Admin-Request': '1' },
        ca,
        servername: host === ip ? '' : host,
        timeout: 10_000,
      },
      (response) => {
        response.resume()
        resolve(response.statusCode)
      },
    )
    asking.on('timeout', () => asking.destroy(new Error('10초 안에 답이 없음')))
    asking.on('error', reject)
    asking.end()
  })
}

// 서버가 꺼져 있으면 Vite가 요청마다 영어 오류를 여러 줄 보인다. 그 까닭 하나만 우리말로 바꾸고 다른 오류는 그대로 둔다.
let answersShown = false
const logger = createLogger('error')
const showError = logger.error
logger.error = (message, options) => {
  if ((options?.error as NodeJS.ErrnoException | undefined)?.code !== 'ECONNREFUSED') showError(message, options)
  // 처음에 물어볼 때의 것은 describeAnswers가 알린다.
  else if (answersShown) console.error(`${new Date().toLocaleTimeString('ko-KR')} 서버가 꺼져 있어 답을 받지 못했어요. 서버를 켜 주세요.`)
}

await run(async () => {
  const { cert, key, server, rootCert } = readCert()
  const { ip, note } = await localIp()
  const hosts = coveredHosts(server, localName(), ip)
  const origins = originsOf(hosts)

  const config: InlineConfig = {
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'error',
    customLogger: logger,
    // 이름으로 열든 IP로 열든 연 주소 그대로 API를 부른다. 두 주소가 섞이면 로그인 쿠키가 가지 않는다.
    define: { 'import.meta.env.VITE_API_BASE_URL': 'location.origin' },
    build: { outDir: 'node_modules/.phone-build' },
    preview: {
      host: ip,
      port: PORT,
      strictPort: true,
      https: { cert, key },
      cors: false,
      // Origin은 바꾸지 않고 그대로 넘긴다. 받을지는 서버의 GYM_ADMIN_ORIGINS가 정한다.
      proxy: { [API_PATHS]: { target: SERVER } },
    },
  }
  console.log('화면을 만들고 있어요. 조금 기다려 주세요.')
  await build(config)
  await preview(config).catch((error: Error) => {
    throw portProblem(error, PORT, 'dev:phone')
  })

  // 서버는 출처를 글자 그대로 견주므로 이름은 받고 IP는 거절할 수 있다. 주소마다 물어본다.
  const answers = await Promise.all(
    origins.map(async (origin, index) => ({
      origin,
      status: await askServer(ip, hosts[index]!, origin, rootCert.toString()).catch((error: NodeJS.ErrnoException) => error.code ?? error.message),
    })),
  )

  console.log(`
${describeAnswers(answers)}

  cd "${fileURLToPath(new URL('../../backend', import.meta.url))}"
${process.env.GYM_SERVER_PORT ? `  $env:GYM_SERVER_PORT="${process.env.GYM_SERVER_PORT}"\n` : ''}  $env:GYM_SERVER_ADDRESS="127.0.0.1"
  $env:GYM_ADMIN_ORIGINS="${serverOrigins(hosts)}"
  .\\gradlew.bat --no-daemon bootRun --args='--spring.profiles.active=local'

${note}${hosts.includes(ip) ? '' : '\n이 주소로는 열 수 없어요. 인증서를 만든 뒤 PC의 주소가 바뀌었어요.'}

집처럼 믿는 와이파이에서만 켜 주세요. 시험용 계정의 비밀번호는 인터넷에 공개돼 있어요. 켜 둔 동안 같은 와이파이의
다른 사람이 로그인해 시험 자료를 보거나 바꿀 수 있어요.
인증서 기한은 ${new Date(server.validTo).toLocaleString('ko-KR')}까지예요. 다 봤으면 Ctrl+C로 꺼요.
코드를 고친 것은 껐다가 다시 켜야 보여요.
`)
  answersShown = true
})
