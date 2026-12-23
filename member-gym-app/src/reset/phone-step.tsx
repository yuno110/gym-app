import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { CloseBar, Screen } from '../components/screen';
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
  onSignup: () => void;
  onCancel: () => void;
};

/** 찾기 1. 가입한 번호를 받아 인증번호를 보낸다. */
export function PhoneStep({
  phone,
  onChange,
  busy,
  result,
  limitedSeconds,
  onRequest,
  onSignup,
  onCancel,
}: Props) {
  const { offline, recheck } = useOffline();
  const formReason = isPhone(phone) ? undefined : '휴대폰 번호를 입력해 주세요';
  const view = getRequestView({ formReason, offline, limitedSeconds, result });
  const request = () => {
    if (!busy && result !== 'not-member' && !view.disabledReason) onRequest();
  };

  return (
    <Screen
      title="비밀번호 찾기"
      lead="가입한 휴대폰 번호로 인증번호를 보내요."
      bar={<CloseBar label="전체 취소" onPress={busy ? undefined : onCancel} />}
      notice={view.notice && !busy && <Notice key={view.notice.title} {...view.notice} />}
      topKey={view.notice?.title}
      footer={
        result === 'not-member' ? (
          <Button large label="회원가입" onPress={onSignup} />
        ) : (
          <>
            {offline && !busy && (
              <Button large kind="secondary" label="다시 시도" onPress={recheck} />
            )}
            <Button
              large
              label={result === 'failed' && !offline && !busy ? '다시 시도' : '인증번호 받기'}
              busy={busy}
              disabledReason={view.disabledReason}
              onPress={request}
            />
          </>
        )
      }
    >
      <Card content="fields">
        <TextField
          label="휴대폰 번호"
          placeholder="010-0000-0000"
          inputMode="numeric"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="done"
          disabled={busy}
          value={phone}
          onChangeText={(text) => onChange(formatPhone(text))}
          onSubmitEditing={request}
        />
      </Card>
    </Screen>
  );
}
