import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getBody, getReadStatus, type Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import { ReadBody } from '../centers/read-body';
import { useClassSheet } from '../classes/use-class-sheet';
import { EmptyState } from '../components/empty-state';
import { IconButton } from '../components/icon-button';
import { Notice } from '../components/notice';
import { RefreshingCard } from '../components/refreshing';
import { BackBar, Screen } from '../components/screen';
import { Text } from '../components/text';
import { addMonths, monthLabel, monthOf } from '../dates/calendar';
import { ScheduleRow } from '../my/schedule-row';
import { memberQueries } from '../queries/app-queries';
import { ACCESS_LOST } from '../queries/member-queries';
import { useOffline } from '../session/use-offline';
import { space } from '../theme/sizes';

/** 지난 수업. 한 달씩 읽는다(16). 글은 docs/member-app/copy.md의 F12-03, F12-21, F12-22를 따른다. */
export default function PastClassesScreen() {
  const { query, center } = useCenters();
  if (!center || !query.data) return null;
  return <PastClasses key={center.centerId} center={center} today={query.data.today} />;
}

function PastClasses({ center, today }: { center: Center; today: string }) {
  const router = useRouter();
  const { owner, query: centers } = useCenters();
  const { offline } = useOffline();
  const thisMonth = monthOf(today);
  const [picked, setPicked] = useState<string | null>(null);
  const month = picked ?? thisMonth;
  const query = useQuery(memberQueries.past(owner, center.centerId, month, today));

  const { notices, topNotice, sheet, gone, isChecking, open, clear } = useClassSheet({
    center,
    today,
    list: query,
  });
  const { refreshing, notice } = getReadStatus({
    offline,
    centers,
    tab: {
      read: query,
      failedTitle: '지난 수업을 불러오지 못했어요',
      accessLost: query.data === ACCESS_LOST,
    },
  });
  const body = getBody(query, centers);
  // 서버는 이른 것부터 준다. 지난 수업은 가까운 날부터 보인다.
  const items = body.kind === 'ready' ? [...body.data].reverse() : [];

  const move = (step: -1 | 1) => () => {
    setPicked(addMonths(month, step));
    clear();
  };

  return (
    <Screen
      title="지난 수업"
      bar={<BackBar onPress={() => router.back()} />}
      onRefresh={memberQueries.readAgain}
      topKey={topNotice}
    >
      {notice && <Notice kind="warn" {...notice} />}
      {refreshing && <RefreshingCard text="새로 확인하는 중" />}
      {notices}
      {gone && !topNotice && <Notice kind="info" title="이 수업을 더 볼 수 없어요" />}
      <View style={styles.month}>
        <Text
          variant="heading18"
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={styles.monthName}
        >
          {monthLabel(month)}
        </Text>
        <IconButton icon="back" label="이전 달" background="fill" onPress={move(-1)} />
        <IconButton
          icon="right"
          label="다음 달"
          background="fill"
          disabled={month >= thisMonth}
          onPress={move(1)}
        />
      </View>
      {body.kind !== 'ready' && (
        <ReadBody
          kind={body.kind}
          loading="지난 수업을 불러오는 중"
          failed="지난 수업을 불러오지 못했어요"
        />
      )}
      {body.kind === 'ready' && items.length === 0 && (
        <EmptyState icon="tabClass" title="이 달의 지난 수업이 없어요" />
      )}
      {items.length > 0 && (
        <View accessibilityRole="list" accessibilityLabel="지난 수업" style={styles.list}>
          {items.map((item) => (
            <ScheduleRow
              key={item.bookingId}
              item={item}
              today={today}
              checking={isChecking(item.classId)}
              onPress={open}
            />
          ))}
        </View>
      )}
      {sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  month: { flexDirection: 'row', alignItems: 'center', gap: space.s4, paddingLeft: space.s6 },
  monthName: { flex: 1 },
  list: { gap: space.s10 },
});
