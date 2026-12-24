import type { UseQueryResult } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Schedule } from '../../../contracts/generated/member';
import { getBody, type Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import { ReadBody } from '../centers/read-body';
import { useClassSheet } from '../classes/use-class-sheet';
import { EmptyState } from '../components/empty-state';
import { ListRow } from '../components/list-row';
import { Notice } from '../components/notice';
import { SectionTitle } from '../components/screen';
import { TextButton } from '../components/text-button';
import { memberQueries } from '../queries/app-queries';
import type { ACCESS_LOST } from '../queries/member-queries';
import { space } from '../theme/sizes';
import { NextClass } from './next-class';
import { ProfileHead } from './profile-head';
import { ScheduleRow } from './schedule-row';

type Props = {
  center: Center;
  today: string;
  /** 예정된 일정(16) */
  query: UseQueryResult<Schedule | typeof ACCESS_LOST>;
  onTopNotice: (title: string) => void;
};

/**
 * 마이페이지의 내용: 이름, 가장 가까운 일정, 내 일정, 지난 수업으로 가는 길. 센터를 바꾸면 처음부터
 * 다시 그린다. 글은 docs/member-app/copy.md의 F12-01~F12-08, F12-24를 따른다.
 */
export function MySchedule({ center, today, query, onTopNotice }: Props) {
  const router = useRouter();
  const { owner, query: centers } = useCenters();
  const readSchedule = () =>
    memberQueries.readPart(memberQueries.upcoming(owner, center.centerId).queryKey);
  const { notices, topNotice, sheet, gone, isChecking, open } = useClassSheet({
    center,
    today,
    list: query,
    onClose: readSchedule,
  });
  useEffect(() => onTopNotice(topNotice), [topNotice, onTopNotice]);

  const body = getBody(query, centers);
  const noSchedule = body.kind !== 'ready' && (
    <ReadBody
      kind={body.kind}
      loading="내 일정을 불러오는 중"
      failed="내 일정을 불러오지 못했어요"
      onRetry={readSchedule}
    />
  );
  if (body.kind === 'access-lost') return noSchedule;
  const [next, ...rest] = body.kind === 'ready' ? body.data : [];

  return (
    <>
      {notices}
      {gone && !topNotice && <Notice kind="info" title="이 수업을 더 볼 수 없어요" />}
      <ProfileHead />
      {next && (
        <NextClass
          item={next}
          today={today}
          checking={isChecking(next.classId)}
          onPress={open}
        />
      )}
      {/* 일정이 하나뿐이면 위의 카드로 충분하다. */}
      {(!next || rest.length > 0) && body.kind !== 'loading' && (
        <SectionTitle>내 일정</SectionTitle>
      )}
      {noSchedule}
      {body.kind === 'ready' && !next && (
        <EmptyState
          icon="tabClass"
          title="예정된 예약이 없어요"
          {...(center.canBrowseClasses && {
            description: '수업예약에서 수업을 골라 예약해 보세요.',
            action: (
              <TextButton label="수업예약으로" onPress={() => router.navigate('/booking')} />
            ),
          })}
        />
      )}
      {rest.length > 0 && (
        <View accessibilityRole="list" accessibilityLabel="내 일정" style={styles.list}>
          {rest.map((item) => (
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
      {body.kind !== 'loading' && (
        <ListRow title="지난 수업" onPress={() => router.push('/past-classes')} />
      )}
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({ list: { gap: space.s10 } });
