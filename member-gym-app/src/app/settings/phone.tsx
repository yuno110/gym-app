import { useQuery } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCenters } from '../../centers/centers-provider';
import { Button } from '../../components/button';
import { Card } from '../../components/card';
import { Notice } from '../../components/notice';
import { BackBar, Screen } from '../../components/screen';
import { Text } from '../../components/text';
import { memberQueries } from '../../queries/app-queries';
import { formatPhone } from '../../session/login-form';
import { space } from '../../theme/sizes';

/** 휴대폰 번호 상세. other는 번호를 바꾸다가 다른 기기에서 바뀐 것을 알고 돌아왔다는 뜻이다. */
export default function PhoneScreen() {
  const router = useRouter();
  const { other } = useLocalSearchParams<{ other?: string }>();
  const { owner } = useCenters();
  const { data: profile } = useQuery(memberQueries.profile(owner));
  if (!profile) return <Redirect href="/settings/account" />;
  return (
    <Screen
      title="휴대폰 번호"
      bar={<BackBar onPress={() => router.back()} />}
      footer={
        <Button
          large
          label="번호 바꾸기"
          onPress={() => {
            router.setParams({ other: undefined });
            router.push('/settings/phone-change');
          }}
        />
      }
    >
      {other && (
        <Notice
          kind="info"
          title="다른 기기에서 번호가 바뀌었어요"
          description="이제 아래 번호로 로그인해요."
        />
      )}
      <Card>
        <View accessible style={styles.phone}>
          <Text color="muted">지금 번호</Text>
          <Text variant="title24">{formatPhone(profile.phone)}</Text>
        </View>
      </Card>
      <Notice
        kind="info"
        title="휴대폰 번호는 로그인 아이디예요"
        description="번호를 바꾸면 새 번호로 로그인해요."
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ phone: { gap: space.s4 } });
