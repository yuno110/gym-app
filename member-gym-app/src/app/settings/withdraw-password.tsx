import { useRouter } from 'expo-router';

import { PasswordScreen } from '../../account/password-screen';
import { session } from '../../session/current-session';

/** 서비스 탈퇴 2. 비밀번호가 맞으면 바로 탈퇴를 보낸다. 그 뒤의 화면은 account/withdrawal-gate.tsx에 있다. */
export default function WithdrawPasswordScreen() {
  const router = useRouter();
  return (
    <PasswordScreen
      purpose="withdraw"
      expired={false}
      onPassed={session.withdraw}
      onBack={() => router.back()}
    />
  );
}
