import type { UseQueryResult } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import type { PassHistory } from '../../../contracts/generated/member';
import { getBody, isRefreshing, type ReadState } from '../centers/center-view';
import { Button } from '../components/button';
import { Card } from '../components/card';
import { Loading } from '../components/loading';
import { Notice } from '../components/notice';
import { SlowRefreshing } from '../components/refreshing';
import { Text } from '../components/text';
import { hasFailed, type ACCESS_LOST } from '../queries/member-queries';
import { space } from '../theme/sizes';
import { getUseRow } from './pass-view';

type Props = {
  /** 이 수강권의 사용 내역(18) */
  query: UseQueryResult<PassHistory | typeof ACCESS_LOST>;
  centers: ReadState;
  today: string;
};

/** 상세의 사용 내역. 읽지 못하면 이 자리만 다시 읽는다. */
export function PassHistoryCard({ query, centers, today }: Props) {
  const body = getBody(query, centers);
  const entries = body.kind === 'ready' ? body.data : undefined;
  return (
    <Card title="사용 내역">
      {!entries && !hasFailed(query) && <Loading text="사용 내역을 새로 불러오는 중" />}
      {entries && isRefreshing(query) && <SlowRefreshing text="사용 내역을 새로 불러오는 중" />}
      {hasFailed(query) && (
        <>
          <Notice
            kind="warn"
            title="사용 내역을 불러오지 못했어요"
            description="연결을 확인한 뒤 다시 시도해 주세요."
          />
          <Button kind="secondary" label="다시 시도" onPress={() => void query.refetch()} />
        </>
      )}
      {entries?.length === 0 && <Text color="muted">사용 내역 없음</Text>}
      {entries && entries.length > 0 && (
        <View accessibilityRole="list" accessibilityLabel="사용 내역" style={styles.list}>
          {/* 줄을 가리킬 번호가 없다. 목록은 통째로 바뀌므로 자리 번호로 충분하다. */}
          {entries.map((entry, index) => (
            <Row key={index} {...getUseRow(entry, today)} />
          ))}
        </View>
      )}
    </Card>
  );
}

function Row({ name, kind, delta, gained, at }: ReturnType<typeof getUseRow>) {
  return (
    <View
      accessible
      accessibilityLabel={[name, kind, delta, at].filter(Boolean).join(', ')}
      style={styles.row}
    >
      <View style={styles.main}>
        <Text variant="body16" weight={700}>
          {name}
        </Text>
        {kind && (
          <Text variant="small13" color="muted">
            {kind}
          </Text>
        )}
      </View>
      <View style={styles.side}>
        <Text variant="body16" weight={700} color={gained ? 'accentText' : 'text'}>
          {delta}
        </Text>
        <Text variant="small13" color="muted">
          {at}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s20 },
  row: { flexDirection: 'row', gap: space.s12 },
  main: { flex: 1, gap: space.s4 },
  side: { alignItems: 'flex-end', gap: space.s4 },
});
