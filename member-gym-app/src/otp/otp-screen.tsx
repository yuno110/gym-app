import { StyleSheet, View } from 'react-native';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { BackBar, CloseBar, Screen } from '../components/screen';
import { Text } from '../components/text';
import { TextButton } from '../components/text-button';
import { TextField } from '../components/text-field';
import { useOffline } from '../session/use-offline';
import { space } from '../theme/sizes';
import { getOtpView } from './otp-view';
import type { useOtp } from './use-otp';

type Props = {
  title: string;
  step?: string;
  otp: ReturnType<typeof useOtp>;
  busy: 'sending' | 'verifying' | null;
  onVerify: () => void;
  onResend: () => void;
  onChangePhone: () => void;
  /** 전체 취소. 설정 안의 번호 변경에는 없고, 그때는 번호 화면으로 가는 뒤로 버튼을 보인다. */
  onCancel?: () => void;
};

/** 문자로 받은 6자리를 넣는 화면. 유효 시간은 보이지 않고 다시 받기까지 남은 시간만 보인다. */
export function OtpScreen({
  title,
  step,
  otp,
  busy,
  onVerify,
  onResend,
  onChangePhone,
  onCancel,
}: Props) {
  const { offline, recheck } = useOffline();
  const view = getOtpView({ ...otp, offline });
  const verify = () => {
    if (!busy && !view.disabledReason) onVerify();
  };

  return (
    <Screen
      title={title}
      step={step}
      lead={`${otp.phone}로 보낸 인증번호 6자리를 입력해 주세요.`}
      bar={
        onCancel ? (
          <CloseBar label="전체 취소" onPress={busy ? undefined : onCancel} />
        ) : (
          <BackBar onPress={busy ? undefined : onChangePhone} />
        )
      }
      notice={view.notice && !busy && <Notice key={view.notice.title} {...view.notice} />}
      topKey={view.notice?.title}
      footer={
        <>
          {offline && !busy && (
            <Button large kind="secondary" label="다시 시도" onPress={recheck} />
          )}
          <Button
            large
            label="확인"
            busy={busy === 'verifying'}
            disabled={busy === 'sending'}
            disabledReason={busy ? undefined : view.disabledReason}
            onPress={verify}
          />
        </>
      }
    >
      <Card content="fields">
        <TextField
          label="인증번호"
          code
          placeholder="000000"
          inputMode="numeric"
          // 문자로 온 번호를 키보드 위에서 바로 넣을 수 있게 한다.
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          returnKeyType="done"
          disabled={busy === 'verifying'}
          error={busy ? undefined : view.error}
          value={otp.code}
          onChangeText={otp.change}
          onSubmitEditing={verify}
        />
        {view.resendWait && !busy ? (
          <View style={styles.resend}>
            <Text variant="label14" color="muted" style={styles.wait}>
              {view.resendWait}
            </Text>
            <Button kind="secondary" disabled label="다시 받기" onPress={onResend} />
          </View>
        ) : (
          <Button
            kind="secondary"
            label="다시 받기"
            busy={busy === 'sending'}
            disabled={offline || busy === 'verifying'}
            onPress={onResend}
          />
        )}
      </Card>
      {!busy && <TextButton label="번호 바꾸기" onPress={onChangePhone} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  resend: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  wait: { flex: 1 },
});
