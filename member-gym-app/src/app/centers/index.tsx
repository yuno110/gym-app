import { useQuery } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getReadStatus } from '../../centers/center-view';
import { useCenters } from '../../centers/centers-provider';
import type { FoundCenter } from '../../centers/join-view';
import { SearchFailed } from '../../centers/search-failed';
import { EmptyState } from '../../components/empty-state';
import { ListRow } from '../../components/list-row';
import { Loading } from '../../components/loading';
import { Notice } from '../../components/notice';
import { RefreshingCard } from '../../components/refreshing';
import { CloseBar, Screen } from '../../components/screen';
import { TextButton } from '../../components/text-button';
import { TextField } from '../../components/text-field';
import { memberQueries } from '../../queries/app-queries';
import { hasFailed } from '../../queries/member-queries';
import { useOffline } from '../../session/use-offline';

/** 글자를 칠 때마다 보내지 않고, 이만큼 멈추면 찾는다. */
const SEARCH_AFTER_MS = 300;

/** 센터 검색(05). 글은 docs/member-app/copy.md의 F4-09~F4-14, F4-19·F4-20을 따른다. */
export default function CenterSearchScreen() {
  const router = useRouter();
  // 상세에서 보던 센터가 사라져 돌아왔으면 gone이 있다.
  const { gone } = useLocalSearchParams<{ gone?: string }>();
  const { owner, query: centers } = useCenters();
  const { offline } = useOffline();
  const [text, setText] = useState('');
  const [word, setWord] = useState('');
  const query = useQuery(memberQueries.search(owner, word));

  useEffect(() => {
    const timer = setTimeout(() => setWord(text.trim()), SEARCH_AFTER_MS);
    return () => clearTimeout(timer);
  }, [text]);

  // 상세에서 돌아오면 검색어와 위치는 그대로 두고 상태만 새로 읽는다. 처음 열 때는 useQuery가 읽는다.
  const opened = useRef(false);
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      if (opened.current) void refetch();
      opened.current = true;
    }, [refetch]),
  );

  const { refreshing, notice } = getReadStatus({
    offline,
    centers,
    tab: { read: query, failedTitle: '센터 목록을 불러오지 못했어요', accessLost: false },
  });

  return (
    <Screen
      title="센터 검색"
      bar={<CloseBar label="검색 닫기" onPress={() => router.back()} />}
      onRefresh={memberQueries.readAgain}
    >
      {notice && <Notice kind="warn" {...notice} />}
      {gone && (
        <Notice
          kind="info"
          title="이 센터 정보를 더 볼 수 없어요"
          description="검색 결과를 새로 불러왔어요."
        />
      )}
      <TextField
        label="센터 이름"
        placeholder="센터 이름으로 찾기"
        icon="search"
        inputMode="search"
        returnKeyType="search"
        value={text}
        onChangeText={(value) => {
          setText(value);
          if (gone) router.setParams({ gone: undefined });
        }}
      />
      {refreshing && <RefreshingCard text="새로 확인하는 중" />}
      <Results
        centers={query.data}
        failed={hasFailed(query)}
        searched={word !== ''}
        onClear={() => {
          setText('');
          setWord('');
        }}
        onOpen={({ centerId, name }) => {
          router.push({ pathname: '/centers/[centerId]', params: { centerId, name } });
          if (gone) router.setParams({ gone: undefined });
        }}
      />
    </Screen>
  );
}

type ResultsProps = {
  centers?: FoundCenter[];
  failed: boolean;
  searched: boolean;
  onClear: () => void;
  onOpen: (center: FoundCenter) => void;
};

function Results({ centers, failed, searched, onClear, onOpen }: ResultsProps) {
  if (!centers) return failed ? <SearchFailed /> : <Loading text="센터를 찾는 중" />;
  if (centers.length > 0) {
    return centers.map((center) => (
      <ListRow
        key={center.centerId}
        title={center.name}
        description={center.address}
        chip={center.status === 'pending' ? '승인 대기 중' : undefined}
        onPress={() => onOpen(center)}
      />
    ));
  }
  return searched ? (
    <EmptyState
      icon="search"
      title="검색 결과가 없어요"
      description="다른 이름으로 찾아보세요."
      action={<TextButton label="검색어 지우기" onPress={onClear} />}
    />
  ) : (
    <EmptyState
      icon="building"
      title="앱에 등록된 센터가 아직 없어요"
      description="나중에 다시 확인해 주세요."
      action={<TextButton label="새로고침" onPress={memberQueries.readAgain} />}
    />
  );
}
