import type { UseQueryResult } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import type { HostInstance } from 'react-native';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { RefreshingCard } from '../components/refreshing';
import { Screen } from '../components/screen';
import { TabHeader } from '../components/tab-header';
import { hasUnread } from '../inbox/inbox-view';
import { memberQueries } from '../queries/app-queries';
import { ACCESS_LOST } from '../queries/member-queries';
import { useOffline } from '../session/use-offline';
import { CenterMenu } from './center-menu';
import { getReadStatus } from './center-view';
import { useCenters } from './centers-provider';

type Props = {
  title: string;
  /** 시안에 제목이 보이지 않는 탭. 낭독에만 남긴다. */
  titleHidden?: boolean;
  /**
   * 이 탭의 내용을 읽는 조회와, 다시 읽지 못했을 때의 제목. failedDescription은 읽을 때까지 할 수 없는
   * 일이 있을 때만 주고, 이때는 다시 시도 버튼도 보인다.
   */
  read?: { query: UseQueryResult<unknown>; failedTitle: string; failedDescription?: string };
  /** 이 값이 바뀌면 맨 위로 올린다. */
  topKey?: string;
  children?: ReactNode;
};

/** 하단 탭이 있는 화면의 틀. 센터 이름과 전환, 새로고침, 끊김 안내를 네 탭이 함께 쓴다. */
export function TabScreen({ title, titleHidden, read, topKey, children }: Props) {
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

  return (
    <>
      <Screen
        title={title}
        titleHidden={titleHidden}
        bar={
          <TabHeader
            centerName={center?.name}
            centerMenuOpen={menuOpen}
            centerRef={centerButton}
            onPressCenter={() => setMenuOpen(true)}
            unread={hasUnread(centers.data, center)}
            onPressBell={() => router.push('/inbox')}
            onPressSettings={() => router.push('/settings')}
          />
        }
        onRefresh={memberQueries.readAgain}
        hasTabBar
        active={active}
        topKey={topKey}
      >
        {notice && (offline || !read?.failedDescription) && <Notice kind="warn" {...notice} />}
        {notice && !offline && read?.failedDescription && (
          <Card>
            <Notice kind="warn" title={notice.title} description={read.failedDescription} />
            <Button kind="secondary" label="다시 시도" onPress={memberQueries.readAgain} />
          </Card>
        )}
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
          onAdd={() => {
            setMenuOpen(false);
            router.push('/centers');
          }}
          onClose={() => setMenuOpen(false)}
          returnFocusRef={centerButton}
        />
      )}
    </>
  );
}
