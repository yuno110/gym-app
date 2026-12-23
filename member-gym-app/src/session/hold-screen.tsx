import { Button } from '../components/button';
import { Notice } from '../components/notice';
import { Screen } from '../components/screen';

type Props = {
  /** 가입 도중이다. */
  signup: boolean;
  onResume: () => void;
};

/** 로그인이나 가입이 어떻게 됐는지 알 수 없어 멈춘 화면. 사용자가 누를 때만 다시 확인한다. */
export function HoldScreen({ signup, onResume }: Props) {
  return (
    <Screen title="접근 보류" footer={<Button large label="확인 재개" onPress={onResume} />}>
      {signup ? (
        <Notice
          kind="warn"
          title="가입 상태를 확인하지 못했어요"
          description="연결을 확인한 뒤 확인 재개를 눌러 주세요."
        />
      ) : (
        <Notice
          kind="warn"
          title="로그인 상태를 확인하지 못했어요"
          description="저장된 정보는 그대로 있어요. 연결을 확인한 뒤 확인 재개를 눌러 주세요."
        />
      )}
    </Screen>
  );
}
