import { Tabs } from 'expo-router/js-tabs';

import { useCenters } from '../../centers/centers-provider';
import {
  CentersFailedScreen,
  CentersLoadingScreen,
  NoCenterScreen,
} from '../../centers/no-center-screens';
import { TabBar, TABS } from '../../components/tab-bar';
import { hasFailed } from '../../queries/member-queries';

/** 등록된 센터가 있을 때만 네 탭을 연다. */
export default function TabsLayout() {
  const { query, center } = useCenters();
  if (!query.data) return hasFailed(query) ? <CentersFailedScreen /> : <CentersLoadingScreen />;
  if (!center) return <NoCenterScreen requests={query.data.requests} />;

  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      {Object.keys(TABS).map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}
