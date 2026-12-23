import { useIsFocused, useRouter } from 'expo-router';
import type { ReactNode } from 'react';

import { Screen } from './screen';
import { TabHeader } from './tab-header';

type Props = { title: string; children?: ReactNode };

/** 하단 탭이 있는 화면의 틀. 센터 이름과 종은 센터·알림을 붙일 때 값을 넘긴다. */
export function TabScreen({ title, children }: Props) {
  const router = useRouter();
  const active = useIsFocused();
  return (
    <Screen
      title={title}
      bar={<TabHeader onPressSettings={() => router.push('/settings')} />}
      hasTabBar
      active={active}
    >
      {children}
    </Screen>
  );
}
