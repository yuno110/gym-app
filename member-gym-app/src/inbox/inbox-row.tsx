import { StyleSheet, View } from 'react-native';

import { Icon } from '../components/icon';
import { Spinner } from '../components/spinner';
import { Text } from '../components/text';
import { Touchable } from '../components/touchable';
import { UnreadMark } from '../components/unread-mark';
import { koreanDateTimeLabel } from '../dates/calendar';
import { radius, space } from '../theme/sizes';
import { useTheme } from '../theme/theme-provider';
import { isSettled, type InboxItem } from './inbox-view';

type Props = {
  item: InboxItem;
  today: string;
  busy: boolean;
  onPress: (item: InboxItem) => void;
};

/** 알림 한 줄. 제목과 본문은 서버가 준 글이라 줄이지 않는다. 더 할 것이 없는 알림은 누를 수 없고 화살표도 없다. */
export function InboxRow({ item, today, busy, onPress }: Props) {
  const { colors } = useTheme();
  const { title, body, createdAt, readAt } = item;
  const time = koreanDateTimeLabel(createdAt, today);
  const label = [title, body, time, readAt === null ? '읽지 않음' : '읽음'].join(', ');
  const text = (
    <View style={styles.body}>
      <Text variant="body16" weight={700}>
        {title}
      </Text>
      <Text>{body}</Text>
      <View style={styles.meta}>
        <Text variant="label14" color="muted">
          {time}
        </Text>
        {readAt === null ? (
          <UnreadMark />
        ) : (
          <Text variant="small13" color="muted">
            읽음
          </Text>
        )}
      </View>
    </View>
  );

  if (isSettled(item)) {
    return (
      <View
        accessible
        accessibilityLabel={label}
        style={[styles.row, { backgroundColor: colors.surface }]}
      >
        {text}
      </View>
    );
  }
  return (
    <Touchable
      accessibilityLabel={busy ? `${label}, 처리 중` : label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={() => onPress(item)}
      background="surface"
      pressedBackground="fill"
      style={styles.row}
    >
      {text}
      {busy ? <Spinner /> : <Icon name="right" size={20} color="muted" />}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    paddingVertical: space.s16,
    paddingLeft: space.s18,
    paddingRight: space.s14,
    borderRadius: radius.r22,
  },
  body: { flex: 1, gap: space.s2 },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.s12,
    rowGap: space.s2,
    marginTop: space.s6,
  },
});
