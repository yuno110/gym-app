import type { UseQueryResult } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { PassList } from '../../../contracts/generated/member';
import type { Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import { PhoneButton } from '../centers/phone-button';
import { ReadBody } from '../centers/read-body';
import { Card } from '../components/card';
import { EmptyState } from '../components/empty-state';
import { Notice } from '../components/notice';
import { SectionTitle } from '../components/screen';
import { StatusChip } from '../components/status-chip';
import { Text } from '../components/text';
import type { ACCESS_LOST } from '../queries/member-queries';
import { space } from '../theme/sizes';
import { holdPeriod, PASS_GONE } from './hold-offer';
import { PassCards } from './pass-cards';
import { getPassesView, holdStatusNames } from './pass-view';
import { useHoldChanges } from './use-hold-changes';

type Props = {
  center: Center;
  today: string;
  query: UseQueryResult<PassList | typeof ACCESS_LOST>;
  /** 알림에서 고른 수강권. 카드를 보인 뒤 onPassShown을 부른다. */
  showPassId?: string;
  onPassShown: () => void;
  onTopNotice: (title: string) => void;
};

/**
 * 수강권 탭의 내용: 카드와 홀딩 관리. 종료일이 지나 카드가 없는 수강권의 홀딩도 관리에 나온다.
 * 센터를 바꾸면 처음부터 다시 그린다.
 */
export function MyPasses({
  center,
  today,
  query,
  showPassId,
  onPassShown,
  onTopNotice,
}: Props) {
  const router = useRouter();
  const { query: centers } = useCenters();
  const [gone, setGone] = useState(false);
  const { notices, topNotice, button, overlays } = useHoldChanges({
    center,
    today,
    passes: query,
    onGone: () => setGone(true),
  });
  const top = [gone && PASS_GONE, topNotice].filter(Boolean).join();
  useEffect(() => onTopNotice(top), [top, onTopNotice]);

  const view = getPassesView(query, centers);
  if (view.kind !== 'empty' && view.kind !== 'cards') {
    return (
      <ReadBody
        kind={view.kind}
        loading="수강권을 불러오는 중"
        failed="수강권을 불러오지 못했어요"
      />
    );
  }
  const passes = view.kind === 'cards' ? view.passes : [];

  return (
    <>
      {gone && <Notice kind="warn" title={PASS_GONE} />}
      {notices}
      {view.kind === 'empty' && (
        <EmptyState icon="ticket" title="보유한 수강권이 없어요. 센터에 문의해 주세요" />
      )}
      {view.kind === 'cards' && (
        <PassCards
          passes={passes}
          showPassId={showPassId}
          onPassShown={onPassShown}
          today={today}
          onOpen={(passId) => {
            setGone(false);
            router.push({ pathname: '/passes/[passId]', params: { passId } });
          }}
        />
      )}
      {view.holds.length > 0 && (
        <>
          <SectionTitle>홀딩 관리</SectionTitle>
          {view.holds.map((hold) => {
            const pass = passes.find(({ passId }) => passId === hold.passId);
            const period = holdPeriod(hold.startsOn, hold.requestedEnd, today);
            return (
              <Card key={hold.holdId}>
                <View style={styles.row}>
                  <View style={styles.text}>
                    {pass && <Text variant="body16">{pass.name}</Text>}
                    <Text
                      variant={pass ? 'label14' : 'body16'}
                      color={pass ? 'muted' : 'text'}
                      weight={pass ? undefined : 600}
                    >
                      {period}
                    </Text>
                  </View>
                  <StatusChip label={holdStatusNames[hold.status]} />
                </View>
                {button(hold, pass)}
                {!center.canManageHolds && (
                  <PhoneButton phone={center.phone} label="센터에 전화 걸기" />
                )}
              </Card>
            );
          })}
        </>
      )}
      {overlays}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  text: { flex: 1, gap: space.s2 },
});
