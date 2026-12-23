import { useRef } from 'react';
import type { TextInputInstance } from 'react-native';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { CloseBar, Screen } from '../components/screen';
import { TextButton } from '../components/text-button';
import { TextField } from '../components/text-field';
import { koreanToday } from '../dates/calendar';
import { getRequestView, type RequestResult } from '../otp/otp-view';
import { PasswordFields } from '../password/password-fields';
import { formatPhone } from '../session/login-form';
import { useOffline } from '../session/use-offline';
import { PersonalFields } from './personal-fields';
import { checkInfo, SIGNUP_TOO_YOUNG, type SignupInfo } from './signup-form';

type Props = {
  info: SignupInfo;
  onChange: (change: Partial<SignupInfo>) => void;
  busy: boolean;
  result: RequestResult | null;
  limitedSeconds: number;
  onRequest: () => void;
  onBack: () => void;
  /** 전체 취소와, 이미 가입된 번호일 때의 로그인 */
  onCancel: () => void;
};

/** 가입 2. 회원 정보를 받고 인증번호를 보낸다. */
export function InfoStep({
  info,
  onChange,
  busy,
  result,
  limitedSeconds,
  onRequest,
  onBack,
  onCancel,
}: Props) {
  const today = koreanToday();
  const { offline, recheck } = useOffline();
  const { errors, disabledReason } = checkInfo(info, today);
  const view = getRequestView({ formReason: disabledReason, offline, limitedSeconds, result });
  const passwordField = useRef<TextInputInstance>(null);
  const nameField = useRef<TextInputInstance>(null);

  const registered = result === 'registered';
  const locked = busy || registered;

  return (
    <Screen
      title="회원가입"
      step="2 회원 정보"
      bar={<CloseBar label="전체 취소" onPress={busy ? undefined : onCancel} />}
      topKey={view.notice?.title}
      footer={
        registered ? (
          <Button large label="로그인" onPress={onCancel} />
        ) : (
          <>
            {offline && !busy && (
              <Button large kind="secondary" label="다시 시도" onPress={recheck} />
            )}
            <Button
              large
              label="인증번호 받기"
              busy={busy}
              disabledReason={view.disabledReason}
              onPress={onRequest}
            />
            {!busy && <TextButton label="이전 단계" onPress={onBack} />}
          </>
        )
      }
    >
      {view.notice && !busy && <Notice key={view.notice.title} {...view.notice} />}
      <Card content="fields">
        <TextField
          label="휴대폰 번호"
          placeholder="010-0000-0000"
          inputMode="numeric"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="next"
          disabled={locked}
          value={info.phone}
          onChangeText={(text) => onChange({ phone: formatPhone(text) })}
          onSubmitEditing={() => passwordField.current?.focus()}
        />
        <PasswordFields
          ref={passwordField}
          label="비밀번호"
          password={info.password}
          confirm={info.confirm}
          onChange={onChange}
          disabled={locked}
          returnKeyType="next"
          onSubmit={() => nameField.current?.focus()}
        />
      </Card>
      <PersonalFields
        ref={nameField}
        info={info}
        onChange={onChange}
        errors={errors}
        tooYoung={SIGNUP_TOO_YOUNG}
        birthDateHelp={SIGNUP_TOO_YOUNG}
        disabled={locked}
      />
    </Screen>
  );
}
