import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useState, type RefObject } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import type { ClassDetail } from '../../../contracts/generated/member';
import type { LoginOwner } from '../api/auth-tokens';
import { ReadFailed } from '../centers/read-body';
import { isRefreshing } from '../centers/center-view';
import { BottomSheet } from '../components/bottom-sheet';
import { Card, LabelValue } from '../components/card';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { RefreshingCard } from '../components/refreshing';
import { StatusChip } from '../components/status-chip';
import { Text } from '../components/text';
import { dateTimeLabel, timeRangeLabel } from '../dates/calendar';
import type { Pass } from '../passes/pass-view';
import { memberQueries } from '../queries/app-queries';
import { ACCESS_LOST, hasFailed } from '../queries/member-queries';
import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import {
  canChoosePass,
  getCancelWarning,
  getExpectation,
  getSelectedPass,
  getUsedPass,
  type Value,
} from './class-detail-view';
import { stateColors } from './class-item';
import { CLASS_STATES, getClassNote, type ClassCard } from './class-view';
import { PassChoices } from './pass-choices';
import { Seats } from './seats';

type Props = {
  owner: LoginOwner;
  centerId: string;
  /** 누른 카드. 상세(14)를 읽는 동안에도 제목을 보인다. */
  card: ClassCard;
  /** 09로 받은 한국의 오늘 */
  today: string;
  offline: boolean;
  visible: boolean;
  onClose: () => void;
  /** 열어 보니 더 볼 수 없는 수업이다. */
  onGone: () => void;
  returnFocusRef: RefObject<HostInstance | null>;
};

/**
 * 수업 상세 시트(14). 지금은 보기만 한다. 예약·취소·대기 버튼은 BottomSheet의 footer에 놓고,
 * 쓸 수강권은 아래의 selected를 쓴다. 글은 docs/member-app/copy.md의 F13-09~F13-15를 따른다.
 */
export function ClassSheet({
  owner,
  centerId,
  card,
  today,
  offline,
  visible,
  onClose,
  onGone,
  returnFocusRef,
}: Props) {
  const focused = useIsFocused();
  const query = useQuery({
    ...memberQueries.classDetail(owner, centerId, card.classId),
    enabled: visible,
    subscribed: focused,
  });
  // 다시 열어 새로 읽는 동안은 거짓이라, 또 거절되면 다시 알린다.
  const gone = query.data === ACCESS_LOST && query.isSuccess && !query.isFetching;
  const detail = query.data === ACCESS_LOST ? undefined : query.data;
  // 예약에 쓴 수강권의 남은 횟수는 17에만 있다.
  const passes = useQuery({
    ...memberQueries.passes(owner, centerId),
    enabled: visible && detail?.action === 'confirmed',
    subscribed: focused,
  });
  const [pickedId, setPickedId] = useState<string | null>(null);
  const selected = detail && canChoosePass(detail) ? getSelectedPass(detail, pickedId) : undefined;

  const leave = useEffectEvent(onGone);
  useEffect(() => {
    if (gone) leave();
  }, [gone]);

  return (
    <BottomSheet
      visible={visible}
      title={detail?.title ?? card.title}
      onClose={onClose}
      returnFocusRef={returnFocusRef}
    >
      {!detail && !hasFailed(query) && <Loading text="수업 정보를 불러오는 중" />}
      {!detail && hasFailed(query) && <ReadFailed title="수업 정보를 불러오지 못했어요" />}
      {detail && (
        <>
          {offline ? (
            <Notice
              kind="warn"
              title="인터넷에 연결되어 있지 않아요"
              description="연결되면 다시 시도해 주세요."
            />
          ) : (
            hasFailed(query) && (
              <Notice
                kind="warn"
                title="수업 정보를 불러오지 못했어요"
                description="연결을 확인한 뒤 다시 시도해 주세요."
              />
            )
          )}
          {isRefreshing(query) && <RefreshingCard text="새로 확인하는 중" />}
          <Details
            detail={detail}
            today={today}
            passes={passes.data === ACCESS_LOST ? [] : (passes.data?.passes ?? [])}
            selected={selected}
            onSelect={setPickedId}
          />
        </>
      )}
    </BottomSheet>
  );
}

type DetailsProps = {
  detail: ClassDetail;
  today: string;
  passes: Pass[];
  selected: ClassDetail['choices'][number] | undefined;
  onSelect: (passId: string) => void;
};

function Details({ detail, today, passes, selected, onSelect }: DetailsProps) {
  const { colors } = useTheme();
  const { action } = detail;
  const choosing = canChoosePass(detail);
  const waiting = action === 'join_waitlist';
  const warning = getCancelWarning(detail, selected);
  const used = getUsedPass(detail, passes);
  const expectation = selected && getExpectation(selected, waiting);
  // 대기 순번은 상태 칩이 보여 준다.
  const note = action === 'waiting' ? null : getClassNote(detail, today);

  return (
    <>
      <View style={styles.when}>
        <Text weight={700} color="accentText">
          {`${dateTimeLabel(detail.startsAt, today).slice(0, -6)} ${timeRangeLabel(detail.startsAt, detail.endsAt)}`}
        </Text>
        {(choosing || action === 'confirmed' || action === 'waiting') && (
          <Text variant="label14" color="muted">
            {`취소 마감 ${dateTimeLabel(detail.cancelClosesAt, today)}`}
          </Text>
        )}
      </View>
      {warning && (
        <Notice kind="warn" title="이 예약은 앱에서 취소할 수 없어요" description={warning} />
      )}
      <Card>
        <View style={styles.who}>
          <Text variant="body16">{detail.instructorName}</Text>
          {!choosing && <State detail={detail} today={today} />}
        </View>
        <Seats card={detail} />
        {note && (
          <Text variant="label14" weight={600}>
            {note}
          </Text>
        )}
      </Card>
      {choosing && (
        <PassChoices
          choices={detail.choices}
          selectedId={selected?.passId}
          onSelect={onSelect}
          waiting={waiting}
          today={today}
        />
      )}
      {expectation && (
        <View style={[styles.expectation, { backgroundColor: colors.accentSoft }]}>
          <Text variant="heading17" accessibilityRole="header">
            {expectation.title}
          </Text>
          {expectation.lines.map((line) =>
            typeof line === 'string' ? (
              <Text key={line} variant="label14" color="muted">
                {line}
              </Text>
            ) : (
              <ValueLine key={line.label} {...line} />
            ),
          )}
        </View>
      )}
      {used && (
        <Card title="이 예약에 쓴 수강권">
          <View style={[styles.used, { backgroundColor: colors.accentSoft }]}>
            <Text variant="body16">{used.name}</Text>
            {used.values.map((value) => (
              <ValueLine key={value.label} {...value} />
            ))}
          </View>
          {used.tail && (
            <Text variant="label14" color="muted">
              {used.tail}
            </Text>
          )}
        </Card>
      )}
      {detail.description && (
        <Card>
          <Text>{detail.description}</Text>
        </Card>
      )}
    </>
  );
}

const ValueLine = ({ label, value, warn }: Value) => (
  <LabelValue label={label} value={value} color={warn ? 'warn' : 'accentText'} />
);

/** 신청할 수 없는 수업의 상태. 지난 내 예약은 달력과 같은 기호와 색으로 보인다. */
function State({ detail, today }: { detail: ClassDetail; today: string }) {
  const { label, look } = CLASS_STATES[detail.action];
  if (look === 'mine') return <StatusChip label={label} />;
  if (look === 'waiting') return <StatusChip quiet label={getClassNote(detail, today) ?? label} />;
  if (look === 'closed') return <StatusChip quiet label={label} />;
  return (
    <Text variant="label14" weight={700} color={stateColors[look].text}>
      {label}
    </Text>
  );
}

const styles = StyleSheet.create({
  when: { paddingHorizontal: space.s8, gap: space.s2 },
  who: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: space.s12,
    rowGap: space.s4,
  },
  expectation: { padding: space.s18, borderRadius: radius.r24, gap: space.s12 },
  used: {
    paddingVertical: space.s14,
    paddingHorizontal: space.s16,
    borderRadius: radius.r18,
    gap: space.s6,
  },
});
