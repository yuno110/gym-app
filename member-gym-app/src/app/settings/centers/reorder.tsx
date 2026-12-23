import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getReadStatus } from '../../../centers/center-view';
import { useCenters } from '../../../centers/centers-provider';
import {
  centersChanged,
  getReorderNotice,
  hasSameCenters,
  moveCenter,
} from '../../../centers/manage-view';
import { commands, usePendingCommands } from '../../../commands/current-commands';
import { Button } from '../../../components/button';
import { IconButton } from '../../../components/icon-button';
import { Notice } from '../../../components/notice';
import { CloseBar, Screen } from '../../../components/screen';
import { Text } from '../../../components/text';
import { useToast } from '../../../components/toast';
import { useOffline } from '../../../session/use-offline';
import { radius, space } from '../../../theme/sizes';
import { useTheme } from '../../../theme/theme-provider';

/** 회원이 옮긴 순서. moved는 마지막으로 옮긴 센터다. */
type Edit = { order: string[]; moved: string };

/** 센터 순서 바꾸기(10). 글은 docs/member-app/copy.md의 F8-07~F8-12, H-17~H-19·H-34를 따른다. */
export default function ReorderScreen() {
  const router = useRouter();
  const showToast = useToast();
  const { colors } = useTheme();
  const { owner, query } = useCenters();
  const { offline } = useOffline();
  /** 아직 옮기지 않았으면 null이고, 서버의 순서를 그대로 보인다. */
  const [edit, setEdit] = useState<Edit | null>(null);
  const [result, setResult] = useState<ReturnType<typeof getReorderNotice>>(null);
  const saving = usePendingCommands().find(
    ({ command }) => command.operation === 'reorder_centers',
  );

  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

  const active = query.data?.active ?? [];
  const saved = active.map(({ centerId }) => centerId);
  // 옮기는 사이 센터가 늘거나 줄었으면 최신 목록에서 다시 정하게 한다.
  if (edit && !hasSameCenters(edit.order, saved)) {
    setEdit(null);
    setResult(centersChanged);
  }
  const order = edit?.order ?? saved;
  const changed = order.join() !== saved.join();

  async function save() {
    setResult(null);
    const outcome = await commands.run(owner, {
      operation: 'reorder_centers',
      input: { centerIds: order },
    });
    if (outcome.kind === 'done') {
      showToast('센터 순서를 저장했어요');
      if (onScreen.current) router.back();
      return;
    }
    const failure = getReorderNotice(outcome);
    if (failure === centersChanged) setEdit(null);
    setResult(failure);
  }

  const { notice } = getReadStatus({ offline, centers: query });

  return (
    <Screen
      title="순서 바꾸기"
      lead="상단 바 센터 선택 목록에 보일 순서예요."
      topKey={result?.title}
      notice={
        (notice || result) && (
          <>
            {notice && <Notice kind="warn" {...notice} />}
            {result && <Notice {...result} />}
          </>
        )
      }
      // 답을 잃어 오래 걸리면 나갈 수 있다. 결과는 나간 뒤에도 계속 확인한다.
      bar={
        saving?.phase !== 'sending' && <CloseBar label="취소" onPress={() => router.back()} />
      }
      footer={
        <Button
          large
          label="저장"
          busy={saving !== undefined}
          disabled={offline}
          disabledReason={changed ? undefined : '순서를 바꾸면 저장할 수 있어요'}
          onPress={save}
        />
      }
    >
      <View accessibilityRole="list" accessibilityLabel="센터 순서" style={styles.list}>
        {order.map((centerId, index) => {
          const name = active.find((center) => center.centerId === centerId)?.name ?? '';
          const move = (step: -1 | 1) => () => {
            setResult(null);
            setEdit({ order: moveCenter(order, index, step), moved: centerId });
          };
          const highlighted = changed && edit?.moved === centerId;
          return (
            <View
              key={centerId}
              style={[
                styles.row,
                { backgroundColor: highlighted ? colors.accentSoft : colors.surface },
              ]}
            >
              <Text weight={700} style={styles.name}>{`${index + 1}. ${name}`}</Text>
              <IconButton
                icon="moveUp"
                label={`${name} 위로`}
                disabled={saving !== undefined || index === 0}
                onPress={move(-1)}
              />
              <IconButton
                icon="moveDown"
                label={`${name} 아래로`}
                disabled={saving !== undefined || index === order.length - 1}
                onPress={move(1)}
              />
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s4,
    minHeight: 60,
    paddingVertical: space.s8,
    paddingLeft: space.s18,
    paddingRight: space.s8,
    borderRadius: radius.r22,
  },
  name: { flex: 1 },
});
