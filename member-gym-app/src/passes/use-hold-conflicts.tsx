import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useRef, useState, type RefObject } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import type { Center } from '../centers/center-view';
import { useCenters } from '../centers/centers-provider';
import { ReadFailed } from '../centers/read-body';
import type { SheetClass } from '../classes/class-sheet';
import { useClassSheet } from '../classes/use-class-sheet';
import { ListRow } from '../components/list-row';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { dateTimeLabel } from '../dates/calendar';
import { memberQueries } from '../queries/app-queries';
import { ACCESS_LOST, hasFailed, type HoldConflict } from '../queries/member-queries';
import { space } from '../theme/sizes';
import { getConflictView, NO_CONFLICT, type Conflict } from './hold-offer';

type Options = {
  center: Center;
  /** 09로 받은 한국의 오늘 */
  today: string;
  conflict: Conflict | null;
  /** 이 화면의 수강권(17) */
  passes: UseQueryResult<unknown>;
};

/**
 * 홀딩과 겹치는 수업을 찾아 보이고, 누르면 상세 시트를 열어 회원이 직접 취소하게 한다.
 * 돌려주는 view는 화면의 맨 위에, sheet는 맨 끝에 둔다.
 */
export function useHoldConflicts({ center, today, conflict, passes }: Options) {
  const { owner } = useCenters();
  const range = conflict?.range ?? null;
  const options = memberQueries.holdConflicts(
    owner,
    center.centerId,
    range ?? { passId: '', fromDate: '', untilDate: '' },
  );
  const query = useQuery({ ...options, enabled: range !== null, subscribed: useIsFocused() });
  const { notices, topNotice, sheet, isChecking, open } = useClassSheet({
    center,
    today,
    list: range ? query : passes,
  });

  /** 겹친 수업을 한 번이라도 보인 충돌. 그 뒤에 목록이 비면 회원이 모두 취소한 것이다. */
  const [shown, setShown] = useState<Conflict | null>(null);
  const items = query.data === ACCESS_LOST ? undefined : query.data;
  if (conflict && items && items.length > 0 && shown !== conflict) setShown(conflict);

  const { notice, list, reason } = conflict
    ? getConflictView(conflict, items, shown === conflict)
    : NO_CONFLICT;

  const view = (
    <>
      {notices}
      {notice && <Notice key={notice.title} {...notice} />}
      {range && !items && !hasFailed(query) && <Loading text="겹치는 수업을 찾는 중" />}
      {range && !items && hasFailed(query) && (
        <ReadFailed
          title="겹치는 수업을 불러오지 못했어요"
          onRetry={() => memberQueries.readPart(options.queryKey)}
        />
      )}
      {list.length > 0 && (
        <View accessibilityRole="list" accessibilityLabel="겹치는 수업" style={styles.list}>
          {list.map((item) => (
            <ConflictRow
              key={item.classId}
              item={item}
              today={today}
              checking={isChecking(item.classId)}
              onPress={open}
            />
          ))}
        </View>
      )}
    </>
  );

  return {
    view,
    sheet,
    topNotice: [topNotice, notice?.title].filter(Boolean).join(),
    /** 겹친 수업 때문에 지금은 신청할 수 없는 까닭 */
    reason,
    /** 겹친 수업이 남아 있거나 찾는 중인지 */
    active: range !== null && (items === undefined || items.length > 0),
  };
}

type RowProps = {
  item: HoldConflict;
  today: string;
  /** 취소의 결과를 아직 모른다. */
  checking: boolean;
  onPress: (card: SheetClass, button: RefObject<HostInstance | null>) => void;
};

function ConflictRow({ item, today, checking, onPress }: RowProps) {
  const button = useRef<HostInstance>(null);
  const waiting = item.status === 'waiting';
  return (
    <ListRow
      ref={button}
      title={`${dateTimeLabel(item.startsAt, today)} ${item.title}`}
      chip={checking ? '확인 중' : waiting ? '대기중' : '예약중'}
      quietChip={checking || waiting}
      onPress={() => onPress(item, button)}
    />
  );
}

const styles = StyleSheet.create({ list: { gap: space.s10 } });
