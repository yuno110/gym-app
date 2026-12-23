import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useState, type RefObject } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { getBody, isRefreshing, type Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import { ReadBody } from '../centers/read-body';
import { commands, usePendingLessons } from '../commands/current-commands';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { EmptyState } from '../components/empty-state';
import { Notice } from '../components/notice';
import { RefreshingCard } from '../components/refreshing';
import { Text } from '../components/text';
import { useToast } from '../components/toast';
import { dateLabel } from '../dates/calendar';
import { memberQueries } from '../queries/app-queries';
import { ACCESS_LOST, hasFailed } from '../queries/member-queries';
import { useOffline } from '../session/use-offline';
import { space } from '../theme/sizes';
import { ClassCalendar } from './class-calendar';
import { ClassItem } from './class-item';
import {
  doneTexts,
  getCheckingNotice,
  getStaleNotice,
  type NoticeText,
} from './class-offer';
import { ClassSheet } from './class-sheet';
import { getPeriod, type CalendarUnit, type ClassCard } from './class-view';

/** 보낸 일의 결과. stale은 처리됐지만 최신 상태를 읽지 못했는지다. */
type Result = { classId: string; notice: NoticeText; stale?: boolean };

type Props = {
  center: Center;
  today: string;
  /** 맨 위에 보이는 안내가 바뀌었다. 목록을 내려 두었어도 보이게 화면을 올린다. */
  onTopNotice: (title: string) => void;
};

type Opened = { card: ClassCard; button: RefObject<HostInstance | null>; visible: boolean };

/**
 * 달력(15)과 고른 날의 수업(13). 카드를 누르면 상세 시트(14)를 연다. 센터를 바꾸면 처음부터 다시 그린다.
 * 글은 docs/member-app/copy.md의 F13-01~F13-08을 따른다.
 */
export function ClassBrowser({ center, today, onTopNotice }: Props) {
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

  const [opened, setOpened] = useState<Opened | null>(null);
  const [gone, setGone] = useState(false);

  const pending = usePendingLessons(centerId);
  const [result, setResult] = useState<Result | null>(null);
  const showToast = useToast();
  const openId = opened?.visible ? opened.card.classId : undefined;
  // 시트를 닫았거나 앱을 다시 켰으면 목록 위에서 알린다.
  const checking = pending
    .filter(({ lesson }) => lesson?.classId !== openId)
    .map(getCheckingNotice)
    .find((notice) => notice !== null);

  // 처리됐지만 다시 읽지 못했으면, 연결이 돌아와 모두 읽힐 때까지 알린다.
  const passes = useQuery({
    ...memberQueries.passes(owner, centerId),
    enabled: result?.stale === true,
    subscribed: focused,
  });
  const reads = [centers, list, calendar, passes];
  if (result?.stale && reads.every((read) => read.isSuccess && !read.isFetching)) setResult(null);

  const outcome = result?.stale || result?.classId !== openId ? result?.notice : undefined;
  const topNotice = [checking?.title, outcome?.title].filter(Boolean).join();
  useEffect(() => onTopNotice(topNotice), [topNotice, onTopNotice]);

  const open = (card: ClassCard, button: RefObject<HostInstance | null>) => {
    setOpened({ card, button, visible: true });
    setGone(false);
    setResult(null);
  };

  /** 그사이 다른 수업의 시트를 열었으면 그대로 둔다. */
  const close = (classId: string) =>
    setOpened((now) => (now?.card.classId === classId ? { ...now, visible: false } : now));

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
      {checking?.kind === 'info' && <Notice {...checking} />}
      {checking?.kind === 'warn' && (
        <Card>
          <Notice {...checking} />
          <Button label="결과 확인" onPress={commands.wakeUp} />
        </Card>
      )}
      {outcome && !result?.stale && <Notice {...outcome} />}
      {outcome && result?.stale && (
        <Card>
          <Notice {...outcome} />
          <Button
            kind="secondary"
            label="상태 다시 확인"
            busy={reads.some((read) => read.isFetching)}
            onPress={memberQueries.readAgain}
          />
        </Card>
      )}
      <ClassCalendar
        unit={unit}
        shown={shown}
        selected={day}
        today={today}
        days={calendar.data === ACCESS_LOST ? [] : (calendar.data ?? [])}
        onSelect={(date) => {
          setPicked(date);
          setMoved(null);
          setGone(false);
          if (!result?.stale) setResult(null);
        }}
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
      {gone && cards && !list.isFetching && !hasFailed(list) && (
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
              checking={pending.some(({ lesson }) => lesson?.classId === card.classId)}
              onPress={open}
            />
          ))}
        </View>
      )}

      {opened && (
        <ClassSheet
          key={opened.card.classId}
          owner={owner}
          centerId={centerId}
          card={opened.card}
          today={today}
          offline={offline}
          visible={opened.visible}
          onClose={() => {
            close(opened.card.classId);
            // 시트에서 이미 본 안내다.
            setResult(null);
          }}
          onGone={() => {
            close(opened.card.classId);
            setGone(true);
            void list.refetch();
          }}
          pending={pending.find(({ lesson }) => lesson?.classId === opened.card.classId)}
          result={result?.classId === opened.card.classId ? result.notice : null}
          onResult={(notice) =>
            setResult(notice && { classId: opened.card.classId, notice })
          }
          onDone={(operation, refreshed) => {
            close(opened.card.classId);
            if (refreshed) showToast(doneTexts[operation]);
            else {
              const notice = getStaleNotice(operation);
              setResult({ classId: opened.card.classId, notice, stale: true });
            }
          }}
          returnFocusRef={opened.button}
        />
      )}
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
