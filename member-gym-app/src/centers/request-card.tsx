import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { MyCenters } from '../../../contracts/generated/member';
import { commands, usePendingCommand } from '../commands/current-commands';
import { WarningItem } from '../components/bullet-list';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { ConfirmDialog } from '../components/confirm-dialog';
import type { Notice } from '../components/notice';
import { StatusChip } from '../components/status-chip';
import { Text } from '../components/text';
import { useToast } from '../components/toast';
import { space } from '../theme/sizes';
import { useCenters } from './centers-provider';
import { getCardNotice } from './join-view';

type JoinRequest = MyCenters['requests'][number];
export type CardNotice = Parameters<typeof Notice>[0] | null;

type Props = {
  request: JoinRequest;
  offline: boolean;
  /** 취소나 지우기를 시작하면 null, 되지 않았으면 화면 위에 보일 안내를 넘긴다. */
  onNotice: (notice: CardNotice) => void;
};

/**
 * 센터 신청 하나. 기다리는 신청은 취소하고, 거절된 신청은 지우거나 다시 신청한다.
 * 글은 docs/member-app/copy.md의 F4-05·F4-35·F4-36·F4-40~F4-43, F8-13·F8-14, F14-23을 따른다.
 */
export function RequestCard({ request, offline, onNotice }: Props) {
  const { centerId, joinRequestId, name } = request;
  const router = useRouter();
  const showToast = useToast();
  const { owner } = useCenters();
  const [confirming, setConfirming] = useState(false);
  const busy = usePendingCommand(centerId)?.command.operation;
  const pending = request.status === 'pending';

  async function change(operation: 'cancel_join' | 'delete_rejected_join', doneText: string) {
    setConfirming(false);
    onNotice(null);
    const outcome = await commands.run(owner, { operation, centerId, input: { joinRequestId } });
    if (outcome.kind === 'done') showToast(doneText);
    else if (outcome.kind !== 'dropped') onNotice(getCardNotice(operation, outcome));
  }

  return (
    <Card>
      <View>
        <View style={styles.head}>
          <Text variant="heading17" style={styles.fill}>
            {name}
          </Text>
          {pending ? <StatusChip label="승인 대기 중" /> : <StatusChip warn label="거절됨" />}
        </View>
        {pending && (
          <Text color="muted" style={styles.description}>
            센터에서 승인하면 이용할 수 있어요.
          </Text>
        )}
      </View>
      {pending && request.canCancelRequest && (
        <Button
          kind="secondary"
          label="신청 취소"
          busy={busy !== undefined}
          disabledReason={offline ? '연결되면 취소할 수 있어요' : undefined}
          onPress={() => setConfirming(true)}
        />
      )}
      {!pending && (
        <View style={styles.actions}>
          {offline && busy === undefined && request.canDeleteRequest && (
            <Text variant="label14" color="muted">
              연결되면 지울 수 있어요
            </Text>
          )}
          <View style={styles.buttons}>
            {request.canDeleteRequest && (
              <View style={styles.fill}>
                <Button
                  half
                  kind="secondary"
                  label="지우기"
                  busy={busy === 'delete_rejected_join'}
                  disabled={offline || busy !== undefined}
                  onPress={() => change('delete_rejected_join', '거절된 신청을 지웠어요')}
                />
              </View>
            )}
            <View style={styles.fill}>
              <Button
                half
                label="다시 신청"
                disabled={busy === 'delete_rejected_join'}
                onPress={() => {
                  onNotice(null);
                  router.push({ pathname: '/centers/[centerId]', params: { centerId, name } });
                }}
              />
            </View>
          </View>
        </View>
      )}
      <ConfirmDialog
        danger
        visible={confirming}
        title={`${name} 신청을 취소할까요?`}
        confirmLabel="신청 취소"
        onConfirm={() => change('cancel_join', '신청을 취소했어요')}
        onCancel={() => setConfirming(false)}
      >
        <Text color="muted">취소하면 센터에 보낸 신청이 사라져요.</Text>
        {!request.canRequestAgain && (
          <WarningItem>
            지금은 새 등록을 받지 않아요. 취소하면 새 등록을 받을 때까지 다시 신청할 수 없어요
          </WarningItem>
        )}
      </ConfirmDialog>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  fill: { flex: 1 },
  description: { marginTop: space.s4 },
  actions: { gap: space.s10 },
  buttons: { flexDirection: 'row', gap: space.s8 },
});
