/** 환경 변수로 받은 서버 주소를 검사한다. 잘못되면 개발자가 고칠 곳을 알 수 있게 바로 오류를 낸다. */
export function parseBaseUrl(value: string | undefined): string {
  const help =
    'admin-gym-webapp/.env.example을 .env로 복사하고 개발 서버를 다시 켜 주세요. 빌드라면 값을 넣고 다시 빌드해 주세요.'

  if (!value) {
    throw new Error(`서버 주소 VITE_API_BASE_URL이 없어요. ${help}`)
  }
  // /api/v1 같은 경로는 생성 코드가 붙이므로 http(s)://호스트[:포트]만 받는다.
  if (!/^https?:\/\/[^\s/?#:]+(:\d+)?\/?$/.test(value)) {
    throw new Error(`서버 주소 VITE_API_BASE_URL의 모양이 잘못됐어요: "${value}". ${help}`)
  }
  return value.replace(/\/$/, '')
}
