import type { UseQueryResult } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import type { HostInstance } from 'react-native';

import { Notice } from '../components/notice';
import { RefreshingCard } from '../components/refreshing';
import { Screen } from '../components/screen';
import { TabHeader } from '../components/tab-header';
import { ACCESS_LOST } from '../queries/member-queries';
import { useOffline } from '../session/use-offline';
import { CenterMenu } from './center-menu';
import { getReadStatus } from './center-view';
import { useCenters } from './centers-provider';

type Props = {
  title: string;
  /** 이 탭의 내용을 읽는 조회와, 다시 읽지 못했을 때의 제목. 당겨서 새로고침하면 함께 읽는다. */
  read?: { query: UseQueryResult<unknown>; failedTitle: string };
  children?: ReactNode;
};

/** 하단 탭이 있는 화면의 틀. 센터 이름과 전환, 새로고침, 끊김 안내를 네 탭이 함께 쓴다. */
export function TabScreen({ title, read, children }: Props) {
  const router = useRouter();
  const active = useIsFocused();
  const { query: centers, center, selectCenter } = useCenters();
  const { offline } = useOffline();
  const [menuOpen, setMenuOpen] = useState(false);
  const centerButton = useRef<HostInstance>(null);

  const { refreshing, notice } = getReadStatus({
    offline,
    centers,
    tab: read && {
      read: read.query,
      failedTitle: read.failedTitle,
      accessLost: read.query.data === ACCESS_LOST,
    },
  });
  const refresh = () => {
    void centers.refetch();
    void read?.query.refetch();
  };

  return (
    <>
      <Screen
        title={title}
        bar={
          <TabHeader
            centerName={center?.name}
            centerMenuOpen={menuOpen}
            centerRef={centerButton}
            onPressCenter={() => setMenuOpen(true)}
            onPressSettings={() => router.push('/settings')}
          />
        }
        onRefresh={refresh}
        hasTabBar
        active={active}
      >
        {notice && <Notice kind="warn" {...notice} />}
        {refreshing && <RefreshingCard text="새로 확인하는 중" />}
        {children}
      </Screen>
      {center && (
        <CenterMenu
          visible={menuOpen}
          centers={centers.data?.active ?? []}
          selectedId={center.centerId}
          onSelect={(centerId) => {
            setMenuOpen(false);
            selectCenter(centerId);
          }}
          onClose={() => setMenuOpen(false)}
          returnFocusRef={centerButton}
        />
      )}
    </>
  );
}
