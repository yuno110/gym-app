import { createServer } from 'node:http'
import { localIp, Problem, readCert, run } from './setup.ts'

// npm run phone:send. 아이폰이 Safari로 루트 인증서를 내려받게 한다. 공개해도 되는 그 파일 하나만 보낸다.

const PORT = 5480
const MINUTES = 10

await run(async () => {
  // 폴더를 여는 서버가 아니라 읽어 둔 내용 하나만 답한다. 열쇠나 다른 파일을 가리킬 길이 없다.
  const { root, rootCert } = readCert()
  const ip = await localIp()

  const server = createServer((request, response) => {
    if (request.url !== '/' || request.method !== 'GET') {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Length': root.length })
    response.end(root)
    console.log(`${new Date().toLocaleTimeString('ko-KR')} 인증서를 보냈어요. 아이폰의 설정 앱에서 8분 안에 설치해 주세요.`)
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', () => reject(new Problem(`${PORT}번 포트를 열지 못했어요. 먼저 켠 phone:send 창이 있으면 끄고 다시 해 주세요.`)))
    server.listen(PORT, ip, resolve)
  })
  setTimeout(() => {
    console.log(`${MINUTES}분이 지나 껐어요. 더 필요하면 다시 켜 주세요.`)
    process.exit(0)
  }, MINUTES * 60_000)

  console.log(`
아이폰을 이 PC와 같은 공유기의 와이파이에 잇고, Safari에서 이 주소를 열어 주세요.

  http://${ip}:${PORT}

구성 프로필을 내려받을지 물으면 허용을 눌러요.
설치할 때 보이는 이름이 "${rootCert.subject.replace('CN=', '')}"인지 봐 주세요. 다르면 설치하지 마세요.
지문(SHA-256)이 보이면 이것과 같아야 해요.
  ${rootCert.fingerprint256}

다 옮겼으면 Ctrl+C로 꺼요. ${MINUTES}분 뒤에는 저절로 꺼져요.
`)
})
