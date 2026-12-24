import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import type { HostInstance } from 'react-native';

import { ConfirmDialog } from '../../components/confirm-dialog';
import { ListGroup, ListRow } from '../../components/list-row';
import { Notice } from '../../components/notice';
import { CloseBar, Screen } from '../../components/screen';
import { session } from '../../session/current-session';
import { useOffline } from '../../session/use-offline';

export default function SettingsScreen() {
  const router = useRouter();
  const { offline } = useOffline();
  const [confirming, setConfirming] = useState(false);
  const logoutRow = useRef<HostInstance>(null);

  // 오프라인에서는 로그아웃을 시작하지 않으므로 떠 있던 확인창도 닫는다.
  if (offline && confirming) setConfirming(false);

  return (
    <Screen title="설정" bar={<CloseBar onPress={() => router.back()} />}>
      {offline && (
        <Notice
          kind="warn"
          title="인터넷에 연결되어 있지 않아요"
          description="연결되면 다시 시도해 주세요."
        />
      )}
      <ListGroup label="설정 메뉴">
        <ListRow grouped title="로그인 정보" onPress={() => router.push('/settings/account')} />
        <ListRow grouped title="화면" onPress={() => router.push('/settings/display')} />
        <ListRow grouped title="센터 관리" onPress={() => router.push('/settings/centers')} />
        <ListRow grouped title="앱 정보" onPress={() => router.push('/settings/app-info')} />
        <ListRow
          ref={logoutRow}
          grouped
          title="로그아웃"
          disabledReason={offline ? '연결되면 로그아웃할 수 있어요' : undefined}
          onPress={() => setConfirming(true)}
        />
        <ListRow
          grouped
          title="서비스 탈퇴"
          disabledReason={offline ? '연결되면 탈퇴할 수 있어요' : undefined}
          onPress={() => router.push('/settings/withdraw')}
        />
        {__DEV__ && (
          <ListRow
            grouped
            title="부품 보기 (개발용)"
            onPress={() => router.push('/settings/parts')}
          />
        )}
      </ListGroup>
      <ConfirmDialog
        visible={confirming}
        title="로그아웃할까요?"
        confirmLabel="로그아웃"
        onConfirm={session.logout}
        onCancel={() => setConfirming(false)}
        returnFocusRef={logoutRow}
      >
        이 폰에서만 로그아웃돼요. 다른 폰은 그대로예요.
      </ConfirmDialog>
    </Screen>
  );
}
