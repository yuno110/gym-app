import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getBody, isRefreshing, type Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import { ReadBody } from '../centers/read-body';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { EmptyState } from '../components/empty-state';
import { Notice } from '../components/notice';
import { RefreshingCard } from '../components/refreshing';
import { Text } from '../components/text';
import { dateLabel } from '../dates/calendar';
import { memberQueries } from '../queries/app-queries';
import { ACCESS_LOST, hasFailed } from '../queries/member-queries';
import { useOffline } from '../session/use-offline';
import { space } from '../theme/sizes';
import { ClassCalendar } from './class-calendar';
import { ClassItem } from './class-item';
import type { NoticeText } from './class-offer';
import { getPeriod, type CalendarUnit } from './class-view';
import { useClassSheet } from './use-class-sheet';

type Props = {
  center: Center;
  today: string;
  /** 알림에서 고른 날. 그날로 옮긴 뒤 onDayOpened를 부른다. */
  openDay?: string;
  onDayOpened: () => void;
  /** 맨 위에 보이는 안내가 바뀌었다. 목록을 내려 두었어도 보이게 화면을 올린다. */
  onTopNotice: (title: string) => void;
  /** 하려던 일이 끝난 까닭. 센터가 닫혀 이 화면이 사라져도 보이도록 탭이 맡아 둔다. */
  onEnded: (notice: NoticeText | null) => void;
};

/**
 * 달력(15)과 고른 날의 수업(13). 카드를 누르면 상세 시트(14)를 연다. 센터를 바꾸면 처음부터 다시 그린다.
 * 글은 docs/member-app/copy.md의 F13-01~F13-08을 따른다.
 */
export function ClassBrowser({ center, today, openDay, onDayOpened, onTopNotice, onEnded }: Props) {
  const { owner, query: centers } = useCenters();
  const { centerId } = center;
  const focused = useIsFocused();
  const { offline } = useOffline();

  // 고르기 전에는 오늘을 따라가서, 자정이 지나 돌아오면 새 오늘이 보인다.
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const [unit, setUnit] = useState<CalendarUnit>('week');
  // 주나 달을 넘겼으면 그 안의 날, 아니면 고른 날이 든 주와 달을 보인다.
  const [moved, setMoved] = useState<string | null>(null);
  const shown = moved ?? day;
  const { fromDate, untilDate } = getPeriod(unit, shown);

  const list = useQuery({ ...memberQueries.classes(owner, centerId, day), subscribed: focused });
  const calendar = useQuery({
    ...memberQueries.calendar(owner, centerId, fromDate, untilDate),
    subscribed: focused,
  });

  const { notices, topNotice, sheet, gone, isChecking, open, clear } = useClassSheet({
    center,
    today,
    list,
    others: [calendar],
    onEnded,
  });
  useEffect(() => onTopNotice(topNotice), [topNotice, onTopNotice]);

  const select = (date: string) => {
    setPicked(date);
    setMoved(null);
    clear();
  };
  const openGivenDay = useEffectEvent(select);
  useEffect(() => {
    if (!openDay) return;
    openGivenDay(openDay);
    onDayOpened();
  }, [openDay, onDayOpened]);

  const body = getBody(list, centers);
  const noList = body.kind !== 'ready' && (
    <ReadBody
      kind={body.kind}
      loading="수업 목록을 불러오는 중"
      failed="수업 목록을 불러오지 못했어요"
    />
  );
  // 센터를 이용할 수 없으면 달력도 보이지 않는다.
  if (body.kind === 'access-lost') return noList;
  const cards = body.kind === 'ready' ? body.data : null;

  return (
    <>
      {notices}
      <ClassCalendar
        unit={unit}
        shown={shown}
        selected={day}
        today={today}
        days={calendar.data === ACCESS_LOST ? [] : (calendar.data ?? [])}
        onSelect={select}
        onMove={(date) => {
          const next = getPeriod(unit, date);
          // 고른 날이 든 주나 달로 돌아왔으면 다시 고른 날을 따라간다.
          setMoved(day >= next.fromDate && day < next.untilDate ? null : date);
        }}
        onChangeUnit={(next) => {
          setUnit(next);
          // 주로 바꾸면 고른 날이 든 주로 간다.
          if (next === 'week') setMoved(null);
        }}
      />
      {hasFailed(calendar) && !offline && (
        <Card>
          <Notice
            kind="warn"
            title="달력 표시를 불러오지 못했어요"
            description="연결을 확인한 뒤 다시 시도해 주세요."
          />
          <Button kind="secondary" label="다시 시도" onPress={memberQueries.readAgain} />
        </Card>
      )}
      {gone && cards && (
        <Notice
          kind="info"
          title="이 수업을 더 볼 수 없어요"
          description="수업 목록을 새로 불러왔어요."
        />
      )}

      <View style={styles.head}>
        <Text variant="heading18" accessibilityRole="header" style={styles.day}>
          {dateLabel(day, today)}
        </Text>
        {cards && cards.length > 0 && (
          <Text variant="label14" color="muted">
            {`${cards.length}개 수업`}
          </Text>
        )}
      </View>
      {cards && hasFailed(list) && !offline && (
        <Notice
          kind="warn"
          title="수업 목록을 불러오지 못했어요"
          description="연결을 확인한 뒤 다시 시도해 주세요."
        />
      )}
      {/* 앱 복귀나 당김으로 09까지 함께 읽을 때는 화면 맨 위에 이미 보인다. */}
      {cards && isRefreshing(list) && !isRefreshing(centers) && (
        <RefreshingCard text="새로 확인하는 중" />
      )}
      {noList}
      {cards?.length === 0 && <EmptyState icon="tabClass" title="예정된 수업이 없습니다" />}
      {cards && cards.length > 0 && (
        <View style={styles.list}>
          {cards.map((card) => (
            <ClassItem
              key={card.classId}
              card={card}
              today={today}
              checking={isChecking(card.classId)}
              onPress={open}
            />
          ))}
        </View>
      )}
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.s12,
    marginTop: space.s12,
    paddingHorizontal: space.s6,
  },
  day: { flexShrink: 1 },
  list: { gap: space.s10 },
});
