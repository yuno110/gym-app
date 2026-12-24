import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button } from '../../components/button';
import { Card, LabelValue } from '../../components/card';
import { ListGroup, ListRow } from '../../components/list-row';
import { Loading } from '../../components/loading';
import { Notice } from '../../components/notice';
import { BackBar, Screen } from '../../components/screen';
import { memberQueries } from '../../queries/app-queries';
import { hasFailed } from '../../queries/member-queries';
import { useBack } from '../../session/use-back';
import { getBuildNumber } from '../../startup/build-number';
import { openStore } from '../../startup/open-store';
import type { VersionInfo } from '../../startup/version-info';
import { versionQuery } from '../../startup/version-query';
import { PRIVACY_POLICY_URL } from '../../terms/privacy-policy';
import { TermsReader } from '../../terms/terms-reader';
import { space } from '../../theme/sizes';

/** 앱 정보. 버전은 빌드 번호로 보인다. 최신인지 읽지 못하면 최신이라고 하지 않는다. */
export default function AppInfoScreen() {
  const router = useRouter();
  const [opened, setOpened] = useState<'service' | 'privacy' | null>(null);
  const query = useQuery(versionQuery);
  const { data: version } = query;
  const failed = hasFailed(query);
  const close = () => setOpened(null);
  useBack(opened ? close : undefined);

  if (opened) return <TermsReader kind={opened} onClose={close} />;

  const openPrivacy = () => {
    if (PRIVACY_POLICY_URL === null) setOpened('privacy');
    else Linking.openURL(PRIVACY_POLICY_URL).catch(() => console.warn('주소를 열지 못했어요.'));
  };

  return (
    <Screen title="앱 정보" bar={<BackBar onPress={() => router.back()} />}>
      {!version && !failed ? (
        <Loading text="버전을 확인하는 중" />
      ) : (
        <>
          <Card>
            <View style={styles.versions}>
              <LabelValue label="지금 버전" value={String(getBuildNumber())} />
              {version && !failed && <LabelValue label="최신 버전" value={String(version.latest)} />}
            </View>
            <VersionState version={failed ? undefined : version} />
          </Card>
          <ListGroup label="앱 정보">
            <ListRow grouped title="이용약관" onPress={() => setOpened('service')} />
            <ListRow grouped title="개인정보처리방침" onPress={openPrivacy} />
          </ListGroup>
        </>
      )}
    </Screen>
  );
}

/** 최신인지. version이 없으면 읽지 못한 것이다. */
function VersionState({ version }: { version?: VersionInfo }) {
  if (!version) {
    return (
      <>
        <Notice
          kind="warn"
          title="최신 버전인지 확인하지 못했어요"
          description="연결을 확인한 뒤 다시 시도해 주세요."
        />
        <Button
          kind="secondary"
          label="다시 확인"
          onPress={() => memberQueries.readPart(versionQuery.queryKey)}
        />
      </>
    );
  }
  const { storeUrl } = version;
  if (!storeUrl) return <Notice kind="ok" title="최신 버전을 쓰고 있어요" />;
  return (
    <>
      <Notice kind="info" title="새 버전이 있어요" />
      <Button label="스토어로 이동" onPress={() => openStore(storeUrl)} />
    </>
  );
}

const styles = StyleSheet.create({ versions: { gap: space.s10 } });
