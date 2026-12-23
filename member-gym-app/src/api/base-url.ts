/** 환경 변수로 받은 서버 주소를 검사한다. 잘못되면 개발자가 고칠 곳을 알 수 있게 바로 오류를 낸다. */
export function parseBaseUrl(value: string | undefined): string {
  const help =
    'member-gym-app/.env.local에 EXPO_PUBLIC_API_BASE_URL=http://<PC의 IP>:8080 처럼 적고 Metro를 다시 켜 주세요.';

  if (!value) {
    throw new Error(`서버 주소 EXPO_PUBLIC_API_BASE_URL이 없어요. ${help}`);
  }
  // /api/v1 같은 경로는 SDK가 붙이므로 http(s)://호스트[:포트]만 받는다.
  if (!/^https?:\/\/[^\s/?#:]+(:\d+)?\/?$/.test(value)) {
    throw new Error(`서버 주소 EXPO_PUBLIC_API_BASE_URL의 모양이 잘못됐어요: "${value}". ${help}`);
  }
  return value.replace(/\/$/, '');
}
