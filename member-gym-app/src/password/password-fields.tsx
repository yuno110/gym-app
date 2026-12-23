import { useRef, useState, type Ref } from 'react';
import { StyleSheet, View, type TextInputInstance } from 'react-native';

import { RuleChecklist } from '../components/rule-checklist';
import { TextField } from '../components/text-field';
import { space } from '../theme/sizes';
import { checkPassword } from './password-rules';

type Props = {
  label: string;
  password: string;
  confirm: string;
  onChange: (change: { password?: string; confirm?: string }) => void;
  disabled: boolean;
  /** 서버가 알려 준 비밀번호 칸의 오류 */
  error?: string;
  returnKeyType: 'next' | 'done';
  onSubmit: () => void;
  ref?: Ref<TextInputInstance>;
};

/** 새로 정할 비밀번호와 확인 칸, 조건 목록. 가입과 비밀번호 찾기가 함께 쓴다. */
export function PasswordFields({
  label,
  password,
  confirm,
  onChange,
  disabled,
  error,
  returnKeyType,
  onSubmit,
  ref,
}: Props) {
  const { rules, errors } = checkPassword(password, confirm);
  /** 아직 치는 중인 칸은 틀렸다고 하지 않는다. */
  const [leftConfirm, setLeftConfirm] = useState(false);
  const confirmField = useRef<TextInputInstance>(null);
  return (
    <>
      <TextField
        ref={ref}
        label={label}
        password
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        disabled={disabled}
        error={errors.password ?? error}
        value={password}
        onChangeText={(text) => onChange({ password: text })}
        onSubmitEditing={() => confirmField.current?.focus()}
      />
      <View style={styles.confirm}>
        <TextField
          ref={confirmField}
          label="비밀번호 확인"
          secret
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType={returnKeyType}
          disabled={disabled}
          error={leftConfirm ? errors.confirm : undefined}
          value={confirm}
          onChangeText={(text) => onChange({ confirm: text })}
          onBlur={() => setLeftConfirm(true)}
          onSubmitEditing={onSubmit}
        />
        <RuleChecklist
          label="비밀번호 조건"
          rules={rules}
          idle={password === '' && confirm === ''}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  confirm: { gap: space.s14 },
});
