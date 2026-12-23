import { useRouter } from 'expo-router';

import { ListGroup, ListRow } from '../../components/list-row';
import { CloseBar, Screen } from '../../components/screen';

export default function SettingsScreen() {
  const router = useRouter();
  return (
    <Screen title="설정" bar={<CloseBar onPress={() => router.back()} />}>
      <ListGroup label="설정 메뉴">
        <ListRow grouped title="화면" onPress={() => router.push('/settings/display')} />
        {__DEV__ && (
          <ListRow
            grouped
            title="부품 보기 (개발용)"
            onPress={() => router.push('/settings/parts')}
          />
        )}
      </ListGroup>
    </Screen>
  );
}
