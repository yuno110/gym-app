import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCenters } from '../centers/centers-provider';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { Notice } from '../components/notice';
import { Text } from '../components/text';
import { Touchable } from '../components/touchable';
import { memberQueries } from '../queries/app-queries';
import { hasFailed } from '../queries/member-queries';
import { formatPhone } from '../session/login-form';
import { useOffline } from '../session/use-offline';
import { radius, space } from '../theme/sizes';

/** 마이페이지 맨 위의 이름과 번호(X2). 읽지 못하면 이 자리만 다시 읽는다. */
export function ProfileHead() {
  const router = useRouter();
  const { owner, query: centers } = useCenters();
  const { offline } = useOffline();
  const options = memberQueries.profile(owner);
  const query = useQuery({ ...options, subscribed: useIsFocused() });
  const { data: profile } = query;
  const failed = hasFailed(query);

  // 프로필은 저장했지만 새 내용을 읽지 못하고 돌아왔다. 한 번 읽히면 지운다.
  const { saved } = useLocalSearchParams<{ saved?: string }>();
  const fresh = query.isSuccess && !query.isFetching;
  useEffect(() => {
    if (saved && fresh) router.setParams({ saved: undefined });
  }, [router, saved, fresh]);

  if (failed && saved) {
    return (
      <Failed
        title="프로필은 저장됐어요"
        description="최신 정보를 불러오지 못했어요. 다시 시도해 주세요."
        onRetry={() => memberQueries.readPart(options.queryKey)}
      />
    );
  }
  // 받아 둔 이름이 보이고 화면 맨 위에서 이미 연결 문제를 알리면 같은 말을 겹쳐 하지 않는다.
  const told = profile !== undefined && (offline || hasFailed(centers));
  return (
    <>
      {failed && !told && (
        <Failed
          title="프로필을 불러오지 못했어요"
          description="연결을 확인한 뒤 다시 시도해 주세요."
          onRetry={() => memberQueries.readPart(options.queryKey)}
        />
      )}
      {profile && (
        <View style={styles.head}>
          <View style={styles.who}>
            <Text variant="title24" weight={800}>
              {profile.name}
            </Text>
            <Text variant="label14" color="muted">
              {formatPhone(profile.phone)}
            </Text>
          </View>
          <Touchable
            onPress={() => router.push('/profile')}
            background="surface"
            pressedBackground="fill"
            style={styles.edit}
          >
            <Text variant="label14" weight={700}>
              프로필 수정
            </Text>
          </Touchable>
        </View>
      )}
    </>
  );
}

type FailedProps = { title: string; description: string; onRetry: () => void };

const Failed = ({ title, description, onRetry }: FailedProps) => (
  <Card>
    <Notice kind="warn" title={title} description={description} />
    <Button kind="secondary" label="다시 시도" onPress={onRetry} />
  </Card>
);

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    paddingTop: space.s8,
    paddingHorizontal: space.s4,
    paddingBottom: space.s4,
  },
  who: { flex: 1 },
  edit: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.s18,
    borderRadius: radius.full,
  },
});
