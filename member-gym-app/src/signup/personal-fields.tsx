import { useRef, useState, type Ref } from 'react';
import { StyleSheet, View, type TextInputInstance } from 'react-native';

import { Card } from '../components/card';
import { ChoiceList } from '../components/choice-list';
import { DatePickerSheet } from '../components/date-picker-sheet';
import { InlineAction } from '../components/inline-action';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { isInRange, isRealDate, koreanToday } from '../dates/calendar';
import { space } from '../theme/sizes';
import {
  EARLIEST_BIRTH_DATE,
  formatBirthDate,
  latestBirthDate,
  type InfoErrors,
  type PersonalInfo,
} from './signup-form';

type Props = {
  /** 실명 칸 */
  ref?: Ref<TextInputInstance>;
  info: PersonalInfo;
  onChange: (change: Partial<PersonalInfo>) => void;
  errors: InfoErrors;
  /** 달력에서 고를 수 없는 날의 까닭 */
  tooYoung: string;
  birthDateHelp?: string;
  disabled: boolean;
};

/** 실명, 생년월일, 성별을 받는 카드. 가입과 프로필 수정이 함께 쓴다. */
export function PersonalFields({
  ref,
  info,
  onChange,
  errors,
  tooYoung,
  birthDateHelp,
  disabled,
}: Props) {
  /** 아직 치는 중인 칸은 틀렸다고 하지 않는다. */
  const [leftName, setLeftName] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const birthDateField = useRef<TextInputInstance>(null);
  const birthDateRange = { min: EARLIEST_BIRTH_DATE, max: latestBirthDate(koreanToday()) };
  // 없는 날짜나 고를 수 없는 날짜를 쳐 두었으면 빈 칸처럼 연도부터 고른다.
  const canPick = isRealDate(info.birthDate) && isInRange(info.birthDate, birthDateRange);

  return (
    <>
      <Card content="fields">
        <TextField
          ref={ref}
          label="실명"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          disabled={disabled}
          error={leftName ? errors.name : undefined}
          value={info.name}
          onChangeText={(name) => onChange({ name })}
          onBlur={() => setLeftName(true)}
          onSubmitEditing={() => birthDateField.current?.focus()}
        />
        <TextField
          ref={birthDateField}
          label="생년월일"
          placeholder="예: 2000-01-31"
          inputMode="numeric"
          autoComplete="birthdate-full"
          returnKeyType="done"
          disabled={disabled}
          error={errors.birthDate}
          help={errors.birthDate ? undefined : birthDateHelp}
          value={info.birthDate}
          onChangeText={(text) => onChange({ birthDate: formatBirthDate(text) })}
          action={
            <InlineAction
              label="달력"
              accessibilityLabel="생년월일, 달력"
              disabled={disabled}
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
            disabled={disabled}
          />
        </View>
      </Card>
      <DatePickerSheet
        visible={calendarOpen}
        title="생년월일"
        selected={canPick ? info.birthDate : undefined}
        yearRange={birthDateRange}
        rangeText={tooYoung}
        onSelect={(birthDate) => onChange({ birthDate })}
        onClose={() => setCalendarOpen(false)}
        returnFocusRef={birthDateField}
      />
    </>
  );
}

const styles = StyleSheet.create({
  gender: { gap: space.s8 },
});
