import { useRef, useState } from 'react';
import { StyleSheet, View, type TextInputInstance } from 'react-native';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { ChoiceList } from '../components/choice-list';
import { DatePickerSheet } from '../components/date-picker-sheet';
import { InlineAction } from '../components/inline-action';
import { Notice } from '../components/notice';
import { RuleChecklist } from '../components/rule-checklist';
import { CloseBar, Screen } from '../components/screen';
import { Text } from '../components/text';
import { TextButton } from '../components/text-button';
import { TextField } from '../components/text-field';
import { isRealDate, koreanToday } from '../dates/calendar';
import { formatPhone } from '../session/login-form';
import { useOffline } from '../session/use-offline';
import { space } from '../theme/sizes';
import {
  checkInfo,
  formatBirthDate,
  getRequestView,
  latestBirthDate,
  type SignupInfo,
} from './signup-form';

const TOO_YOUNG = '만 14세 미만은 가입할 수 없어요';

type Props = {
  info: SignupInfo;
  onChange: (change: Partial<SignupInfo>) => void;
  busy: boolean;
  registered: boolean;
  failed: boolean;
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
  registered,
  failed,
  limitedSeconds,
  onRequest,
  onBack,
  onCancel,
}: Props) {
  const today = koreanToday();
  const { offline, recheck } = useOffline();
  const { rules, errors, disabledReason } = checkInfo(info, today);
  const view = getRequestView({
    formReason: disabledReason,
    offline,
    limitedSeconds,
    failed,
    registered,
  });
  /** 아직 치는 중인 칸은 틀렸다고 하지 않는다. */
  const [left, setLeft] = useState({ confirm: false, name: false });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const passwordField = useRef<TextInputInstance>(null);
  const confirmField = useRef<TextInputInstance>(null);
  const nameField = useRef<TextInputInstance>(null);
  const birthDateField = useRef<TextInputInstance>(null);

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
        <TextField
          ref={passwordField}
          label="비밀번호"
          password
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          disabled={locked}
          value={info.password}
          onChangeText={(password) => onChange({ password })}
          onSubmitEditing={() => confirmField.current?.focus()}
        />
        <View style={styles.confirm}>
          <TextField
            ref={confirmField}
            label="비밀번호 확인"
            secret
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            disabled={locked}
            error={left.confirm ? errors.confirm : undefined}
            value={info.confirm}
            onChangeText={(confirm) => onChange({ confirm })}
            onBlur={() => setLeft({ ...left, confirm: true })}
            onSubmitEditing={() => nameField.current?.focus()}
          />
          <RuleChecklist
            label="비밀번호 조건"
            rules={rules}
            idle={info.password === '' && info.confirm === ''}
          />
        </View>
      </Card>
      <Card content="fields">
        <TextField
          ref={nameField}
          label="실명"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          disabled={locked}
          error={left.name ? errors.name : undefined}
          value={info.name}
          onChangeText={(name) => onChange({ name })}
          onBlur={() => setLeft({ ...left, name: true })}
          onSubmitEditing={() => birthDateField.current?.focus()}
        />
        <TextField
          ref={birthDateField}
          label="생년월일"
          placeholder="예: 2000-01-31"
          inputMode="numeric"
          autoComplete="birthdate-full"
          returnKeyType="done"
          disabled={locked}
          error={errors.birthDate}
          help={errors.birthDate ? undefined : TOO_YOUNG}
          value={info.birthDate}
          onChangeText={(text) => onChange({ birthDate: formatBirthDate(text) })}
          action={
            <InlineAction
              label="달력"
              accessibilityLabel="생년월일, 달력"
              disabled={locked}
              onPress={() => setCalendarOpen(true)}
            />
          }
        />
        <View style={styles.gender}>
          <Text variant="label14" weight={700} accessible={false}>
            성별
          </Text>
          <ChoiceList
            inCard
            label="성별"
            options={[
              { value: 'female', label: '여성' },
              { value: 'male', label: '남성' },
            ]}
            value={info.gender}
            onChange={(gender) => onChange({ gender })}
            disabled={locked}
          />
        </View>
      </Card>
      <DatePickerSheet
        visible={calendarOpen}
        title="생년월일"
        selected={isRealDate(info.birthDate) ? info.birthDate : undefined}
        range={{ max: latestBirthDate(today) }}
        rangeText={TOO_YOUNG}
        onSelect={(birthDate) => onChange({ birthDate })}
        onClose={() => setCalendarOpen(false)}
        returnFocusRef={birthDateField}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  confirm: { gap: space.s14 },
  gender: { gap: space.s8 },
});
