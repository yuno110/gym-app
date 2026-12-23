import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { CenterCard } from '../../../centers/center-card';
import { getReadStatus, type Center } from '../../../centers/center-view';
import { useCenters } from '../../../centers/centers-provider';
import { DisconnectDialog } from '../../../centers/disconnect-dialog';
import {
  alreadyDisconnected,
  getDisconnectChecking,
  getDisconnectNotice,
} from '../../../centers/manage-view';
import { RequestCard, type CardNotice } from '../../../centers/request-card';
import { commands, usePendingCommands } from '../../../commands/current-commands';
import { Button } from '../../../components/button';
import { Card } from '../../../components/card';
import { EmptyState } from '../../../components/empty-state';
import { Loading } from '../../../components/loading';
import { Notice } from '../../../components/notice';
import { RefreshingCard } from '../../../components/refreshing';
import { BackBar, Screen, SectionTitle } from '../../../components/screen';
import { useToast } from '../../../components/toast';
import { memberQueries, queryClient } from '../../../queries/app-queries';
import { hasFailed } from '../../../queries/member-queries';
import { useOffline } from '../../../session/use-offline';
import { space } from '../../../theme/sizes';

/** 연결 끊기 확인창. sent는 회원이 확정해 보냈는지다. */
type Leaving = { center: Center; button: RefObject<HostInstance | null>; sent: boolean };

/**
 * 센터 관리. 등록한 센터의 연결 끊기(11, 12)와 순서 바꾸기, 센터 추가, 내 신청을 모은다.
 * 글은 docs/member-app/copy.md의 F8-01~F8-06, F8-24~F8-29를 따른다.
 */
export default function CentersScreen() {
  const router = useRouter();
  const showToast = useToast();
  const { owner, query } = useCenters();
  const { offline } = useOffline();
  const pending = usePendingCommands();
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const [result, setResult] = useState<CardNotice>(null);

  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

  // 이 화면을 열거나 다른 화면에서 돌아올 때마다 09를 새로 읽는다.
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const disconnecting = pending.filter(({ command }) => command.operation === 'disconnect_center');
  const checking = getDisconnectChecking(disconnecting.map(({ phase }) => phase));
  const reordering = pending.some(({ command }) => command.operation === 'reorder_centers');

  // 답을 잃었으면 확인창을 닫고 화면 위에서 결과를 확인하는 중임을 알린다.
  const lost = disconnecting.some(
    ({ command, phase }) => command.centerId === leaving?.center.centerId && phase !== 'sending',
  );
  if (lost) setLeaving(null);

  /** 그사이 다른 센터의 확인창을 열었으면 그대로 둔다. */
  const closeDialog = ({ centerId }: Center) =>
    setLeaving((current) => (current?.center.centerId === centerId ? null : current));

  async function disconnect(center: Center) {
    setResult(null);
    setLeaving((current) => current && { ...current, sent: true });
    const outcome = await commands.run(owner, {
      operation: 'disconnect_center',
      centerId: center.centerId,
      input: {},
    });
    closeDialog(center);
    if (outcome.kind !== 'done') {
      setResult(getDisconnectNotice(outcome));
      return;
    }
    showToast(`${center.name} 연결을 끊었어요`);
    const left = queryClient.getQueryData(memberQueries.centers(owner).queryKey)?.active;
    if (onScreen.current && left?.length === 0) router.dismissTo('/');
  }

  async function showGone(center: Center) {
    const fresh = await memberQueries.refreshCenters(owner);
    closeDialog(center);
    setResult(alreadyDisconnected(fresh));
  }

  const { refreshing, notice } = getReadStatus({
    offline,
    centers: query,
    tab: { read: query, failedTitle: '센터 정보를 확인하지 못했어요', accessLost: false },
  });
  const addCenter = () => router.push('/centers');
  const { active, requests, today } = query.data ?? { active: [], requests: [], today: '' };

  return (
    <Screen
      title="센터 관리"
      bar={<BackBar onPress={() => router.back()} />}
      onRefresh={memberQueries.readAgain}
      topKey={[result?.title, checking?.title].join()}
    >
      {notice && <Notice kind="warn" {...notice} />}
      {checking?.kind === 'info' && <Notice {...checking} />}
      {checking?.kind === 'warn' && (
        <Card>
          <Notice {...checking} />
          <Button label="결과 확인" onPress={commands.wakeUp} />
        </Card>
      )}
      {result && <Notice {...result} />}
      {refreshing && <RefreshingCard text="새로 확인하는 중" />}

      {!query.data && !hasFailed(query) && <Loading text="등록된 센터를 확인하는 중" />}
      {!query.data && hasFailed(query) && (
        <EmptyState
          icon="cloudOff"
          title="센터 정보를 확인하지 못했어요"
          description="연결을 확인한 뒤 다시 시도해 주세요."
          action={<Button kind="secondary" label="다시 시도" onPress={memberQueries.readAgain} />}
        />
      )}

      {query.data && <SectionTitle>등록한 센터</SectionTitle>}
      {active.map((center) => (
        <CenterCard
          key={center.centerId}
          center={center}
          onDisconnect={(_, button) => {
            setResult(null);
            setLeaving({ center, button, sent: false });
          }}
        />
      ))}
      {query.data && active.length === 0 && (
        <EmptyState
          icon="building"
          title="등록된 센터가 없어요"
          action={<Button kind="secondary" label="센터 추가" onPress={addCenter} />}
        />
      )}
      {active.length === 1 && <Button kind="secondary" label="센터 추가" onPress={addCenter} />}
      {active.length > 1 && (
        <View style={styles.buttons}>
          <View style={styles.half}>
            <Button
              half
              kind="secondary"
              label="순서 바꾸기"
              busy={reordering}
              onPress={() => {
                setResult(null);
                router.push('/settings/centers/reorder');
              }}
            />
          </View>
          <View style={styles.half}>
            <Button half kind="secondary" label="센터 추가" onPress={addCenter} />
          </View>
        </View>
      )}

      {requests.length > 0 && <SectionTitle>내 신청</SectionTitle>}
      {requests.map((request) => (
        <RequestCard
          key={request.joinRequestId}
          request={request}
          offline={offline}
          onNotice={setResult}
        />
      ))}

      {leaving && !lost && (
        <DisconnectDialog
          key={leaving.center.centerId}
          owner={owner}
          center={leaving.center}
          today={today}
          offline={offline}
          busy={leaving.sent}
          onConfirm={() => disconnect(leaving.center)}
          onClose={() => setLeaving(null)}
          onGone={() => showGone(leaving.center)}
          returnFocusRef={leaving.button}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', gap: space.s8 },
  half: { flex: 1 },
});
