import { useQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent, type RefObject } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import type { LoginOwner } from '../api/auth-tokens';
import { BulletList, WarningItem } from '../components/bullet-list';
import { Button } from '../components/button';
import { ConfirmDialog } from '../components/confirm-dialog';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { Text } from '../components/text';
import { memberQueries } from '../queries/app-queries';
import { hasFailed, ReadError } from '../queries/member-queries';
import { space } from '../theme/sizes';
import type { Center } from './center-view';
import { getDisconnectImpact } from './manage-view';

type Props = {
  owner: LoginOwner;
  center: Center;
  /** 서버가 09로 준 한국의 오늘 */
  today: string;
  offline: boolean;
  /** 연결 끊기를 보내고 답을 기다리는 중 */
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
  /** 열어 보니 이미 연결이 끊긴 센터다. */
  onGone: () => void;
  returnFocusRef: RefObject<HostInstance | null>;
};

/**
 * 연결을 끊으면 생기는 일(11)을 보이고 확정을 받는다. 열 때마다 새로 읽고, 읽지 못했으면 끊을 수 없다.
 * 글은 docs/member-app/copy.md의 F8-15~F8-23, F14-22를 따른다.
 */
export function DisconnectDialog({
  owner,
  center,
  today,
  offline,
  busy,
  onConfirm,
  onClose,
  onGone,
  returnFocusRef,
}: Props) {
  const query = useQuery({
    ...memberQueries.disconnectPreview(owner, center.centerId),
    // 끊는 동안에는 보던 내용을 그대로 둔다.
    enabled: !busy,
  });
  const gone = query.error instanceof ReadError && query.error.code === 'ACCESS_DENIED';
  const failed = !busy && !gone && (offline || hasFailed(query));
  const preview = failed || gone ? undefined : query.data;
  const impact = preview && getDisconnectImpact(preview, today);

  const leave = useEffectEvent(onGone);
  useEffect(() => {
    if (gone) leave();
  }, [gone]);

  return (
    <ConfirmDialog
      visible
      danger
      title={`${center.name} 연결을 끊을까요?`}
      confirmLabel="연결 끊기"
      confirmDisabled={!preview}
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onClose}
      returnFocusRef={returnFocusRef}
    >
      {!failed && !preview && (
        <View style={styles.loading}>
          <Loading plain text="바뀌는 일정을 확인하는 중" />
        </View>
      )}
      {failed && (
        <>
          <Notice
            kind="warn"
            title="바뀌는 일정을 확인하지 못했어요"
            description="확인한 뒤에 연결을 끊을 수 있어요. 다시 시도해 주세요."
          />
          <Button label="다시 시도" onPress={memberQueries.readAgain} />
        </>
      )}
      {preview && !preview.canRequestAgain && (
        <WarningItem>
          지금은 새 등록을 받지 않아요. 연결을 끊으면 새 등록을 받을 때까지 다시 신청할 수 없어요
        </WarningItem>
      )}
      {impact?.none && <Text color="muted">취소되거나 남는 예약·대기가 없어요.</Text>}
      {impact && <BulletList muted items={impact.items} />}
    </ConfirmDialog>
  );
}

const styles = StyleSheet.create({
  loading: { paddingTop: space.s20, paddingBottom: space.s4 },
});
