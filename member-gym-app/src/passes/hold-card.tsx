import { useRouter } from 'expo-router';
import { Fragment, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Center } from '../centers/center-view';
import { PhoneButton } from '../centers/phone-button';
import { Button } from '../components/button';
import { Card, LabelValue } from '../components/card';
import { StatusChip } from '../components/status-chip';
import { Text } from '../components/text';
import { useOffline } from '../session/use-offline';
import { space } from '../theme/sizes';
import { getApplyBlock, getHoldButtonReason, holdPeriod, type ManagedHold } from './hold-offer';
import { holdStatusNames, type Pass } from './pass-view';

type Props = {
  pass: Pass;
  /** 이 센터에서 취소하거나 끝낼 수 있는 홀딩 */
  managed: ManagedHold[];
  center: Center;
  today: string;
  /** 이 수강권에 보낸 변경의 결과를 아직 모른다. */
  busy: boolean;
  renderButton: (hold: ManagedHold, pass: Pass) => ReactNode;
};

/** 상세의 홀딩: 남은 일수와 횟수, 신청, 내역 */
export function HoldCard({ pass, managed, center, today, busy, renderButton }: Props) {
  const router = useRouter();
  const closed = !center.canManageHolds;
  const { offline } = useOffline();
  // 연결이 돌아와도 신청할 수 없으면 그 까닭을 먼저 알린다.
  const reason =
    getHoldButtonReason('create_hold', { closed, offline: false }) ??
    getApplyBlock(pass, today)?.reason ??
    getHoldButtonReason('create_hold', { closed, offline });

  const findManaged = ({ holdId }: Pass['holds'][number]) =>
    managed.find((item) => item.holdId === holdId);
  // 서버는 이른 것부터 준다. 취소하거나 끝낼 수 있는 것을 맨 위에, 나머지는 최근 것부터 보인다.
  const holds = [...pass.holds]
    .reverse()
    .sort((a, b) => Number(!!findManaged(b)) - Number(!!findManaged(a)));

  return (
    <Card title="홀딩">
      <View style={styles.values}>
        <LabelValue label="남은 홀딩 일수" value={`${pass.holdDaysLeft}일`} />
        <LabelValue label="남은 홀딩 횟수" value={`${pass.holdsLeft}회`} />
      </View>
      <Button
        kind="secondary"
        label="홀딩 신청"
        disabledReason={reason}
        disabled={busy}
        onPress={() =>
          router.push({ pathname: '/passes/[passId]/hold', params: { passId: pass.passId } })
        }
      />
      {closed && <PhoneButton phone={center.phone} label="센터에 전화 걸기" />}
      <Text variant="body16" accessibilityRole="header">
        홀딩 내역
      </Text>
      {pass.holds.length === 0 && <Text color="muted">홀딩 내역이 없어요.</Text>}
      {pass.holds.length > 0 && (
        <View accessibilityRole="list" accessibilityLabel="홀딩 내역" style={styles.list}>
          {holds.map((hold) => {
            const own = findManaged(hold);
            const end = hold.status === 'ended_early' ? hold.effectiveEnd : hold.requestedEnd;
            const period = holdPeriod(hold.startsOn, end, today);
            const status = holdStatusNames[hold.status];
            return (
              <Fragment key={hold.holdId}>
                <View accessible accessibilityLabel={`${period}, ${status}`} style={styles.row}>
                  <Text weight={600} style={styles.period}>
                    {period}
                  </Text>
                  <StatusChip label={status} quiet={!own} />
                </View>
                {own && renderButton(own, pass)}
              </Fragment>
            );
          })}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  values: { gap: space.s10 },
  list: { gap: space.s14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  period: { flex: 1 },
});
