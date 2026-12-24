import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { BackBar, Screen } from '../components/screen';
import { TextField } from '../components/text-field';
import { getRequestView, type RequestResult } from '../otp/otp-view';
import { formatPhone, isPhone } from '../session/login-form';
import { useOffline } from '../session/use-offline';

type Props = {
  phone: string;
  onChange: (phone: string) => void;
  busy: boolean;
  result: RequestResult | null;
  limitedSeconds: number;
  onRequest: () => void;
  onBack: () => void;
};

/** 번호 변경 2. 새 번호를 받아 인증번호를 보낸다. */
export function NewPhoneStep({
  phone,
  onChange,
  busy,
  result,
  limitedSeconds,
  onRequest,
  onBack,
}: Props) {
  const { offline } = useOffline();
  // 이미 가입된 번호는 안내 대신 칸의 오류로 알린다.
  const registered = result === 'registered';
  const view = getRequestView({
    formReason: registered
      ? '표시된 항목을 고쳐 주세요'
      : isPhone(phone)
        ? undefined
        : '휴대폰 번호를 입력해 주세요',
    offline,
    limitedSeconds,
    result: registered ? null : result,
  });
  const showLead = busy || (limitedSeconds === 0 && result !== 'taken');
  const request = () => {
    if (!busy && !view.disabledReason) onRequest();
  };

  return (
    <Screen
      title="새 번호 입력"
      lead={showLead ? '바꿀 휴대폰 번호로 인증번호를 보내요.' : undefined}
      bar={<BackBar onPress={busy ? undefined : onBack} />}
      notice={view.notice && !busy && <Notice key={view.notice.title} {...view.notice} />}
      topKey={view.notice?.title}
      footer={
        <Button
          large
          label={result === 'failed' && !offline && !busy ? '다시 시도' : '인증번호 받기'}
          busy={busy}
          disabledReason={view.disabledReason}
          onPress={request}
        />
      }
    >
      <Card content="fields">
        <TextField
          label="새 휴대폰 번호"
          placeholder="010-0000-0000"
          inputMode="numeric"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="done"
          disabled={busy}
          error={registered && !busy ? '이미 가입된 번호예요. 다른 번호를 입력해 주세요' : undefined}
          value={phone}
          onChangeText={(text) => onChange(formatPhone(text))}
          onSubmitEditing={request}
        />
      </Card>
    </Screen>
  );
}
