import { StyleSheet, View } from 'react-native';

import type { ClassDetail } from '../../../contracts/generated/member';
import { Card } from '../components/card';
import { CheckMark } from '../components/check-mark';
import { Text } from '../components/text';
import { Touchable } from '../components/touchable';
import { radius, space } from '../theme/sizes';
import { getPassRow } from './class-detail-view';

type Props = {
  choices: ClassDetail['choices'];
  selectedId: string | undefined;
  onSelect: (passId: string) => void;
  /** 보낸 요청의 결과를 기다리는 동안은 바꿀 수 없다. */
  disabled: boolean;
  /** 대기 신청에 쓸 수강권을 고르는 중 */
  waiting: boolean;
  today: string;
};

/** 사용할 수강권 고르기. 쓸 수 없는 권도 이유와 함께 보인다. 글은 copy.md의 F13-11·F13-12를 따른다. */
export function PassChoices({
  choices,
  selectedId,
  onSelect,
  disabled,
  waiting,
  today,
}: Props) {
  if (choices.length === 0) {
    return (
      <Card title="사용할 수강권">
        <Text color="muted">보유한 수강권이 없어요</Text>
      </Card>
    );
  }
  const canPick = choices.some(({ eligible }) => eligible);
  return (
    <Card title="사용할 수강권">
      <View accessibilityRole="radiogroup" accessibilityLabel="사용할 수강권" style={styles.list}>
        {choices.map((choice) => {
          const selected = choice.passId === selectedId;
          const row = getPassRow(choice, { today, selected, waiting });
          if (!choice.eligible) {
            return (
              <View
                key={choice.passId}
                accessible
                accessibilityLabel={[
                  `${row.name} (선택할 수 없음)`,
                  row.period,
                  row.hold,
                  ...row.reasons,
                  `남은 횟수 ${row.left}`,
                ]
                  .filter(Boolean)
                  .join(', ')}
                style={[styles.row, canPick ? styles.indented : styles.alone]}
              >
                <View style={styles.main}>
                  <Text variant="body16" color="muted">
                    {row.name}
                  </Text>
                  <Text
                    variant="small13"
                    weight={row.periodWarn ? 700 : 400}
                    color={row.periodWarn ? 'warn' : 'muted'}
                  >
                    {row.period}
                  </Text>
                  {row.hold && (
                    <Text variant="small13" weight={700} color="warn">
                      {row.hold}
                    </Text>
                  )}
                  {row.reasons.map((reason) => (
                    <Text key={reason} variant="small13" weight={600} color="warn" style={styles.why}>
                      {`✕ ${reason}`}
                    </Text>
                  ))}
                </View>
                <Text weight={700} color={row.leftWarn ? 'warn' : 'muted'}>
                  {row.left}
                </Text>
              </View>
            );
          }
          return (
            <Touchable
              key={choice.passId}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              accessibilityLabel={[
                row.name,
                row.period,
                `${row.cancels.label} ${row.cancels.value}`,
                `남은 횟수 ${row.left}`,
              ].join(', ')}
              onPress={() => onSelect(choice.passId)}
              background={selected ? 'accentSoft' : undefined}
              pressedBackground="fill"
              style={styles.row}
            >
              <CheckMark round checked={selected} disabled={disabled} />
              <View style={styles.main}>
                <Text variant="body16">{row.name}</Text>
                <Text variant="small13" color="muted">
                  {row.period}
                </Text>
                <Text variant="small13" color="muted">
                  {`${row.cancels.label} ${row.cancels.value}`}
                </Text>
              </View>
              <Text
                variant="heading17"
                weight={selected ? 800 : 700}
                color={selected ? 'accentText' : 'text'}
              >
                {row.left}
              </Text>
            </Touchable>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s4, marginTop: -space.s4, marginHorizontal: -space.s6, marginBottom: -space.s6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    padding: space.s14,
    borderRadius: radius.r18,
  },
  // 고를 수 있는 권의 동그라미만큼 들여 이름을 맞춘다.
  indented: { paddingLeft: 52 },
  alone: { paddingVertical: space.s10, paddingHorizontal: space.s6 },
  main: { flex: 1 },
  why: { marginTop: space.s2 },
});
