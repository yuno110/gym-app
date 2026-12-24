import { useQuery } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { ReadFailed } from '../../centers/read-body';
import { useCenters } from '../../centers/centers-provider';
import { Button } from '../../components/button';
import { Card, LabelValue } from '../../components/card';
import { ListGroup, ListRow } from '../../components/list-row';
import { Loading } from '../../components/loading';
import { Notice } from '../../components/notice';
import { BackBar, Screen } from '../../components/screen';
import { getProfileSummary } from '../../my/profile-form';
import { memberQueries } from '../../queries/app-queries';
import { hasFailed } from '../../queries/member-queries';
import { formatPhone } from '../../session/login-form';
import { useOffline } from '../../session/use-offline';

/**
 * 로그인 정보(X2). 프로필 수정과 번호 변경을 여기서 연다. phone과 saved는 번호를 바꿨거나 프로필을 저장하고
 * 돌아왔다는 뜻이다. 글은 docs/member-app/copy.md의 F7-01~F7-04, F7-09·F7-10, F7-27·F7-28을 따른다.
 */
export default function AccountScreen() {
  const router = useRouter();
  const { phone: changed, saved } = useLocalSearchParams<{ phone?: string; saved?: string }>();
  const { owner } = useCenters();
  const { offline } = useOffline();
  const query = useQuery(memberQueries.profile(owner));
  const { data: profile, refetch } = query;
  const failed = hasFailed(query);
  const retry = () => memberQueries.readPart(memberQueries.profile(owner).queryKey);

  // 이 화면을 열거나 돌아올 때마다 새로 읽는다.
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const open = (go: () => void) => {
    router.setParams({ phone: undefined, saved: undefined });
    go();
  };

  // 바꾼 것은 끝났는데 새 내용을 읽지 못했다. 옛 내용을 보이지 않고 조회만 다시 한다.
  const unread = failed && (changed ? '휴대폰 번호를 바꿨어요' : saved && '프로필은 저장됐어요');

  return (
    <Screen title="로그인 정보" bar={<BackBar onPress={() => router.back()} />} topKey={changed}>
      {unread && (
        <Card>
          <Notice
            kind="warn"
            title={unread}
            description="최신 정보를 불러오지 못했어요. 다시 시도해 주세요."
          />
          <Button kind="secondary" label="다시 시도" onPress={retry} />
        </Card>
      )}
      {!unread && failed && !(offline && profile) && (
        <ReadFailed title="로그인 정보를 불러오지 못했어요" onRetry={retry} />
      )}
      {!profile && !failed && <Loading text="로그인 정보를 불러오는 중" />}
      {profile && !unread && (!failed || offline) && (
        <>
          {offline && (
            <Notice
              kind="warn"
              title="인터넷에 연결되어 있지 않아요"
              description="연결되면 다시 시도해 주세요."
            />
          )}
          {changed && (
            <Notice
              kind="ok"
              title="휴대폰 번호를 바꿨어요"
              description="다음부터 새 번호로 로그인해요."
            />
          )}
          <ListGroup label="로그인 정보">
            <ListRow
              grouped
              title="프로필 수정"
              description={getProfileSummary(profile)}
              onPress={() =>
                open(() => router.push({ pathname: '/profile', params: { from: 'account' } }))
              }
            />
            <ListRow
              grouped
              title="휴대폰 번호"
              description={formatPhone(profile.phone)}
              onPress={() => open(() => router.push('/settings/phone'))}
            />
          </ListGroup>
          <Card>
            <LabelValue label="로그인 수단" value="휴대폰" />
          </Card>
        </>
      )}
    </Screen>
  );
}
