import { Loading } from '../components/loading';
import { Screen } from '../components/screen';

/** 탈퇴를 처리하는 동안의 화면. 뒤로 갈 수 없다. */
export function WithdrawingScreen() {
  return (
    <Screen title="서비스 탈퇴">
      <Loading text="탈퇴를 처리하는 중" />
    </Screen>
  );
}
