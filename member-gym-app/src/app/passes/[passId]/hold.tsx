import { useQuery } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { getBody, getReadStatus, type Center } from '../../../centers/center-view';
import { useCenters } from '../../../centers/centers-provider';
import { PhoneButton } from '../../../centers/phone-button';
import { ReadBody } from '../../../centers/read-body';
import type { NoticeText } from '../../../classes/class-offer';
import { Button } from '../../../components/button';
import { Card, LabelValue } from '../../../components/card';
import { DateField } from '../../../components/date-field';
import { DatePickerSheet } from '../../../components/date-picker-sheet';
import { Notice } from '../../../components/notice';
import { RefreshingCard } from '../../../components/refreshing';
import { BackBar, Screen } from '../../../components/screen';
import { Text } from '../../../components/text';
import { dateLabel } from '../../../dates/calendar';
import { HoldDialog } from '../../../passes/hold-dialog';
import {
  explainApply,
  getApplyBlock,
  getApplyOffer,
  getEndRange,
  getEndRangeText,
  getHoldButtonReason,
  getHoldEffects,
  getStartRange,
  getStartRangeText,
  keepDates,
  type Conflict,
  type HoldDates,
  type HoldOffer,
} from '../../../passes/hold-offer';
import type { Pass } from '../../../passes/pass-view';
import { sendHold } from '../../../passes/send-hold';
import { useHoldConflicts } from '../../../passes/use-hold-conflicts';
import { useHoldStatus } from '../../../passes/use-hold-status';
import { memberQueries } from '../../../queries/app-queries';
import { ACCESS_LOST } from '../../../queries/member-queries';
import { useOffline } from '../../../session/use-offline';
import { radius, space } from '../../../theme/sizes';
import { useTheme } from '../../../theme/theme-provider';

/** 홀딩 신청(19). 상세에서 열고, 신청하면 상세로 돌아간다. */
export default function HoldScreen() {
  const { passId } = useLocalSearchParams<{ passId: string }>();
  const { query, center } = useCenters();
  if (!center || !query.data) return <Redirect href="/" />;
  return (
    <HoldForm key={center.centerId} center={center} passId={passId} today={query.data.today} />
  );
}

function HoldForm({
  center,
  passId,
  today,
}: {
  center: Center;
  passId: string;
  today: string;
}) {
  const router = useRouter();
  const { owner, query: centers } = useCenters();
  const { offline } = useOffline();
  const { centerId } = center;
  const passes = useQuery(memberQueries.passes(owner, centerId));
  const body = getBody(passes, centers);
  const pass =
    body.kind === 'ready' ? body.data.passes.find((item) => item.passId === passId) : undefined;

  const [picked, setPicked] = useState<Partial<HoldDates>>({});
  const [picking, setPicking] = useState<'start' | 'end' | null>(null);
  /** 확인창에 보인 내용과 그때 고른 날짜 */
  const [asked, setAsked] = useState<{ offer: HoldOffer; dates: HoldDates } | null>(null);
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<NoticeText | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const startField = useRef<HostInstance>(null);
  const endField = useRef<HostInstance>(null);
  const button = useRef<HostInstance>(null);

  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  const goBack = () => {
    if (onScreen.current) router.back();
  };

  const status = useHoldStatus({ centerId, passId, reads: [passes], onSettled: goBack });
  const conflicts = useHoldConflicts({ center, today, conflict, passes });

  const settled = passes.isSuccess && !passes.isFetching;
  const gone = body.kind === 'ready' && settled && !pass;
  // 더 볼 수 없는 수강권이면 상세가 알리고 목록으로 돌아간다.
  useEffect(() => {
    if (gone) router.dismissTo({ pathname: '/passes/[passId]', params: { passId } });
  }, [gone, passId, router]);

  // 날이 바뀌거나 남은 일수가 줄면 고를 수 없게 된 날은 비운다.
  const dates = pass ? keepDates(pass, picked, today) : {};
  const complete =
    dates.startsOn !== undefined && dates.requestedEnd !== undefined
      ? { startsOn: dates.startsOn, requestedEnd: dates.requestedEnd }
      : undefined;
  const closed = !center.canManageHolds;
  const block = pass ? getApplyBlock(pass, today) : null;
  const notice = refused ?? block?.notice;
  const reason =
    getHoldButtonReason('create_hold', { closed, offline }) ??
    block?.reason ??
    conflicts.reason ??
    (complete ? undefined : '시작일과 종료일을 골라 주세요');
  const waiting = status.isBusy(passId);
  const locked = sending || waiting;

  function pick(change: Partial<HoldDates>) {
    if (!pass) return;
    setPicked(keepDates(pass, { ...dates, ...change }, today));
    setRefused(null);
    setConflict(null);
  }

  function ask(from: Pass, chosen: HoldDates) {
    setRefused(null);
    setConflict(null);
    const offer = getApplyOffer(from, chosen, today);
    setAsked(offer && { offer, dates: chosen });
  }

  async function confirm({ offer, dates: chosen }: NonNullable<typeof asked>) {
    setSending(true);
    const result = await sendHold({
      owner,
      centerId,
      passId,
      offer,
      centers,
      passes,
      rebuild(latest) {
        const now = latest.passes.passes.find((item) => item.passId === passId);
        return now ? getApplyOffer(now, chosen, latest.today) : null;
      },
      explain: (code, latest) => explainApply(code, passId, latest),
    });
    setSending(false);
    setAsked(null);
    if (result.kind === 'done') {
      status.finish('create_hold', result.refreshed);
      if (result.refreshed) goBack();
    }
    if (result.kind !== 'refused') return;
    const { refusal } = result;
    if (refusal.kind === 'notice') setRefused(refusal.notice);
    else if (refusal.kind === 'conflict') {
      setConflict({ operation: 'create_hold', range: offer.range });
    } else void passes.refetch();
  }

  const { refreshing, notice: readNotice } = getReadStatus({
    offline,
    centers,
    tab: {
      read: passes,
      failedTitle: '수강권을 불러오지 못했어요',
      accessLost: passes.data === ACCESS_LOST,
    },
  });
  // 처리된 뒤에는 최신 상태를 읽을 때까지 안내만 둔다.
  const form = pass && !status.isStale;

  return (
    <Screen
      title="홀딩 신청"
      bar={<BackBar onPress={() => router.back()} />}
      topKey={[status.topNotice, notice?.title, conflicts.topNotice].filter(Boolean).join()}
      footer={
        form &&
        !waiting && (
          <>
            <Button
              ref={button}
              large
              label="신청"
              disabledReason={reason}
              onPress={() => complete && ask(pass, complete)}
            />
            {closed && <PhoneButton phone={center.phone} label="센터에 전화 걸기" />}
          </>
        )
      }
    >
      {readNotice && !status.isStale && <Notice kind="warn" {...readNotice} />}
      {refreshing && !sending && <RefreshingCard text="새로 확인하는 중" />}
      {status.notices}
      {notice && <Notice key={notice.title} {...notice} />}
      {conflicts.view}
      {!pass && (
        <ReadBody
          kind={body.kind === 'ready' ? 'loading' : body.kind}
          loading="수강권을 불러오는 중"
          failed="수강권을 불러오지 못했어요"
        />
      )}
      {form && (
        <>
          <Card title={pass.name}>
            <View style={styles.values}>
              <LabelValue label="남은 홀딩 일수" value={`${pass.holdDaysLeft}일`} />
              <LabelValue label="남은 홀딩 횟수" value={`${pass.holdsLeft}회`} />
            </View>
          </Card>
          <Card content="fields">
            <DateField
              ref={startField}
              label="시작일"
              placeholder="날짜를 골라 주세요"
              value={dates.startsOn && dateLabel(dates.startsOn, today)}
              disabled={locked || closed || block !== null}
              onPress={() => setPicking('start')}
            />
            <DateField
              ref={endField}
              label="종료일"
              placeholder="날짜를 골라 주세요"
              value={dates.requestedEnd && dateLabel(dates.requestedEnd, today)}
              disabled={locked || closed || block !== null || !dates.startsOn}
              onPress={() => setPicking('end')}
            />
          </Card>
          {complete && !closed && !block && !conflicts.active && (
            <Effects pass={pass} dates={complete} today={today} />
          )}
          <DatePickerSheet
            visible={picking === 'start'}
            title="시작일"
            selected={dates.startsOn}
            today={today}
            range={getStartRange(pass, today)}
            rangeText={getStartRangeText(pass, today)}
            onSelect={(startsOn) => pick({ startsOn })}
            onClose={() => setPicking(null)}
            returnFocusRef={startField}
          />
          {dates.startsOn && (
            <DatePickerSheet
              visible={picking === 'end'}
              title="종료일"
              selected={dates.requestedEnd}
              start={dates.startsOn}
              today={today}
              range={getEndRange(pass, dates.startsOn)}
              rangeText={getEndRangeText(pass, dates.startsOn, today)}
              onSelect={(requestedEnd) => pick({ requestedEnd })}
              onClose={() => setPicking(null)}
              returnFocusRef={endField}
            />
          )}
        </>
      )}
      {asked && (
        <HoldDialog
          offer={asked.offer}
          visible={!(sending && status.isChecking)}
          busy={sending}
          offline={offline}
          onConfirm={() => confirm(asked)}
          onCancel={() => setAsked(null)}
          returnFocusRef={button}
        />
      )}
      {conflicts.sheet}
    </Screen>
  );
}

/** 신청하면 바뀌는 것 */
function Effects({ pass, dates, today }: { pass: Pass; dates: HoldDates; today: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.effects, { backgroundColor: colors.accentSoft }]}>
      <Text variant="heading17" accessibilityRole="header">
        홀딩하면
      </Text>
      {getHoldEffects(pass, dates, today).map(({ label, value }) => (
        <LabelValue key={label} label={label} value={value} color="accentText" />
      ))}
      <Text variant="label14" color="muted">
        홀딩 기간에는 이 수강권으로 예약할 수 없어요.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  values: { gap: space.s10 },
  effects: { padding: space.s18, borderRadius: radius.r24, gap: space.s12 },
});
