import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import type { ClassDetail } from '../../../contracts/generated/member';
import type { LoginOwner } from '../api/auth-tokens';
import { ReadFailed } from '../centers/read-body';
import { isRefreshing } from '../centers/center-view';
import { commands } from '../commands/current-commands';
import type { PendingCommand } from '../commands/commands';
import { BottomSheet } from '../components/bottom-sheet';
import { BulletList, WarningItem } from '../components/bullet-list';
import { Button } from '../components/button';
import { Card, LabelValue } from '../components/card';
import { ConfirmDialog } from '../components/confirm-dialog';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { RefreshingCard } from '../components/refreshing';
import { StatusChip } from '../components/status-chip';
import { Text } from '../components/text';
import { dateTimeLabel, timeRangeLabel } from '../dates/calendar';
import type { Pass } from '../passes/pass-view';
import { memberQueries, queryClient } from '../queries/app-queries';
import { ACCESS_LOST, hasFailed, NOTHING_LEFT } from '../queries/member-queries';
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
import {
  findUsedPass,
  getBlockCode,
  getBlockedNotice,
  getCancelOffer,
  getCheckingNotice,
  getEndedNotice,
  getFailedNotice,
  getNewOffer,
  getOutcomeNotice,
  getSheetButton,
  isSameOffer,
  type LessonOperation,
  type NoticeText,
  type Offer,
} from './class-offer';
import { PassChoices } from './pass-choices';
import { Seats } from './seats';

export type SheetClass = Pick<ClassCard, 'classId' | 'title'>;

type Props = {
  owner: LoginOwner;
  centerId: string;
  /** 누른 수업. 상세(14)를 읽는 동안에도 제목을 보인다. */
  card: SheetClass;
  /** 09로 받은 한국의 오늘 */
  today: string;
  offline: boolean;
  /** 이 센터에서 무엇을 할 수 있는지 아직 확인하지 못했다. */
  centerUnknown: boolean;
  visible: boolean;
  onClose: () => void;
  /** 열어 보니 더 볼 수 없는 수업이다. */
  onGone: () => void;
  /** 이 수업에서 더 할 것이 없다. 하려던 일이 있었으면 그 안내를 함께 준다. */
  onEnded: (notice: NoticeText | null) => void;
  /** 이 수업에 보내고 결과를 아직 모르는 요청 */
  pending: PendingCommand | undefined;
  /** 앞서 보냈지만 되지 않은 일의 안내 */
  result: NoticeText | null;
  onResult: (notice: NoticeText | null) => void;
  /** 처리됐다. refreshed는 화면의 내용도 새로 읽었는지다. */
  onDone: (operation: LessonOperation, refreshed: boolean) => void;
  returnFocusRef: RefObject<HostInstance | null>;
};

/**
 * 수업 상세 시트(14). 예약, 예약 취소, 대기 신청, 대기 취소(22~25)를 여기서 확정해 보낸다.
 * 확인창과 안내의 글은 class-offer.ts, 나머지는 docs/member-app/copy.md의 F13-09~F13-18을 따른다.
 */
export function ClassSheet({
  owner,
  centerId,
  card,
  today,
  offline,
  centerUnknown,
  visible,
  onClose,
  onGone,
  onEnded,
  pending,
  result,
  onResult,
  onDone,
  returnFocusRef,
}: Props) {
  const focused = useIsFocused();
  const query = useQuery({
    ...memberQueries.classDetail(owner, centerId, card.classId),
    enabled: visible,
    subscribed: focused,
  });
  // 다시 열어 새로 읽는 동안은 거짓이라, 또 거절되면 다시 알린다.
  const settled = query.isSuccess && !query.isFetching;
  const gone = settled && query.data === ACCESS_LOST;
  const detail = typeof query.data === 'object' ? query.data : undefined;
  // 예약에 쓴 수강권의 남은 횟수는 17에만 있다.
  const passes = useQuery({
    ...memberQueries.passes(owner, centerId),
    enabled: visible && detail?.action === 'confirmed',
    subscribed: focused,
  });
  const [pickedId, setPickedId] = useState<string | null>(null);
  const selected = detail && canChoosePass(detail) ? getSelectedPass(detail, pickedId) : undefined;

  // 확인창에 보인 내용. sending은 회원이 확정해 보내는 중인지다.
  const [offer, setOffer] = useState<Offer | null>(null);
  const [sending, setSending] = useState(false);
  const button = useRef<HostInstance>(null);
  // 답을 잃었으면 확인창을 닫고 시트에서 결과를 확인하는 중임을 알린다.
  // 한 번 물어도 결과를 모르면 언제 알지 몰라 닫을 수 있게 한다. 닫아도 확인은 계속한다.
  const checking = pending && getCheckingNotice(pending);
  const busy = pending ? !pending.unsure : sending;
  // 보내는 중이면 submit이 결과와 함께 닫는다. 결과를 확인하는 중이면 닫고 목록 위에서 알린다.
  const ended = visible && settled && query.data === NOTHING_LEFT && (!sending || !!checking);

  // 취소하면 돌아오는 횟수는 예약에 쓴 수강권(17)을 알아야 보일 수 있다.
  const passList = passes.data === ACCESS_LOST ? [] : (passes.data?.passes ?? []);
  const cancelling = detail?.canCancelBooking === true;
  const usedPass = detail && findUsedPass(detail, passList);
  const passMissing = cancelling && !usedPass && (hasFailed(passes) || passes.isSuccess);
  const action = detail && getSheetButton(detail, { selected, offline });

  function ask() {
    if (!detail) return;
    onResult(null);
    // 다시 읽은 뒤에도 앱이 다른 수강권으로 바꾸지 않도록 지금 것을 고른 것으로 둔다.
    if (selected) setPickedId(selected.passId);
    setOffer(
      selected ? getNewOffer(detail, selected, today) : getCancelOffer(detail, usedPass),
    );
  }

  /** 보내기 직전에 14를 새로 읽어, 회원이 확인한 내용 그대로일 때만 보낸다. */
  async function submit(confirmed: Offer, seen: ClassDetail) {
    const pressedAt = Date.now();
    const { operation, input } = confirmed.action;
    const [fresh, freshPasses] = await Promise.all([
      query.refetch(),
      operation === 'cancel_booking' ? passes.refetch() : null,
    ]);
    // 더 볼 수 없는 수업이면 아래의 onGone이 시트를 닫는다.
    if (fresh.data === ACCESS_LOST) return;
    if (fresh.isSuccess && fresh.data === NOTHING_LEFT) {
      onEnded(getEndedNotice(operation, seen));
      return;
    }
    const failed = !fresh.isSuccess || (freshPasses && !freshPasses.isSuccess);
    if (failed || fresh.data === NOTHING_LEFT) {
      onResult(getFailedNotice(operation));
      return;
    }
    let now: Offer | null;
    if ('passId' in input) {
      const pass = fresh.data.choices.find(
        ({ passId, eligible }) => passId === input.passId && eligible,
      );
      now = pass ? getNewOffer(fresh.data, pass, today) : null;
    } else {
      const list = freshPasses?.data === ACCESS_LOST ? undefined : freshPasses?.data?.passes;
      now = getCancelOffer(fresh.data, findUsedPass(fresh.data, list ?? []));
    }
    if (!isSameOffer(confirmed, now)) {
      const code =
        now?.action.operation === operation
          ? 'STATE_CHANGED'
          : getBlockCode(confirmed.action, fresh.data);
      onResult(getBlockedNotice(operation, code, fresh.data));
      return;
    }
    const lesson = { centerId, classId: card.classId, warned: confirmed.warned };
    const outcome = await commands.run(owner, confirmed.action, { lesson, pressedAt });
    if (outcome.kind === 'done') {
      onDone(operation, outcome.refreshed);
      return;
    }
    const latest = queryClient.getQueryData(
      memberQueries.classDetail(owner, centerId, card.classId).queryKey,
    );
    const notice = getOutcomeNotice(
      operation,
      outcome,
      latest === ACCESS_LOST ? undefined : latest,
      seen,
    );
    if (latest === NOTHING_LEFT) onEnded(notice);
    else onResult(notice);
  }

  async function confirm(confirmed: Offer) {
    if (!detail) return;
    setSending(true);
    await submit(confirmed, detail);
    setSending(false);
    setOffer(null);
  }

  const leave = useEffectEvent(onGone);
  useEffect(() => {
    if (gone) leave();
  }, [gone]);
  const end = useEffectEvent(() => onEnded(null));
  useEffect(() => {
    if (ended) end();
  }, [ended]);

  return (
    <BottomSheet
      visible={visible}
      title={detail?.title ?? card.title}
      onClose={onClose}
      busy={busy}
      topKey={[result?.title, checking?.title].filter(Boolean).join()}
      returnFocusRef={returnFocusRef}
      footer={
        checking ? (
          <Button
            label="결과 확인"
            busy={pending?.phase === 'checking'}
            onPress={commands.wakeUp}
          />
        ) : (
          action && (
            <Button
              ref={button}
              {...action}
              disabledReason={
                action.disabledReason ??
                (centerUnknown ? '센터 정보를 확인한 뒤 취소할 수 있어요' : undefined)
              }
              disabled={cancelling && !usedPass}
              onPress={ask}
            />
          )
        )
      }
    >
      {checking ? <Notice {...checking} /> : result && <Notice {...result} />}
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
          {passMissing && !offline && (
            <Card>
              <Notice
                kind="warn"
                title="수강권을 불러오지 못했어요"
                description="연결을 확인한 뒤 다시 시도해 주세요."
              />
              <Button
                kind="secondary"
                label="다시 시도"
                busy={passes.isFetching}
                onPress={memberQueries.readAgain}
              />
            </Card>
          )}
          {isRefreshing(query) && !sending && <RefreshingCard text="새로 확인하는 중" />}
          <Details
            detail={detail}
            today={today}
            passes={passList}
            selected={selected}
            onSelect={(passId) => {
              setPickedId(passId);
              onResult(null);
            }}
            locked={busy || pending !== undefined}
          />
        </>
      )}
      {offer && (
        <ConfirmDialog
          visible={!checking}
          title={offer.title}
          confirmLabel={offer.confirmLabel}
          danger={offer.danger}
          busy={sending}
          confirmDisabled={offline}
          onConfirm={() => confirm(offer)}
          onCancel={() => setOffer(null)}
          returnFocusRef={button}
        >
          {offline && (
            <Notice
              kind="warn"
              title="인터넷에 연결되어 있지 않아요"
              description="연결되면 다시 시도해 주세요."
            />
          )}
          {offer.warning && <WarningItem>{offer.warning}</WarningItem>}
          <BulletList muted items={offer.items} />
        </ConfirmDialog>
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
  locked: boolean;
};

function Details({ detail, today, passes, selected, onSelect, locked }: DetailsProps) {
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
      {detail.canCancelWait && !detail.canAutoConfirm && (
        <Notice
          kind="info"
          title="지금은 자리가 나도 자동으로 예약되지 않아요"
          description="취소 마감까지 예약으로 바뀌지 않으면 대기가 끝나요."
        />
      )}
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
          disabled={locked}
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
