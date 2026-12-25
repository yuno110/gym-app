import { useEffect, useEffectEvent, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { IconButton } from '../components/icon-button';
import { Text } from '../components/text';
import { space } from '../theme/sizes';
import { PassCard } from './pass-card';
import { getPassFace, type Pass } from './pass-view';

const GAP = space.s12;

/** 수강권 카드를 한 장씩 옆으로 넘긴다. 손으로 밀거나 아래의 이전·다음 버튼을 누른다. */
export function PassCards({
  passes,
  today,
  showPassId,
  onOpen,
}: {
  passes: Pass[];
  today: string;
  /**
   * 이 수강권의 카드로 넘기고, 카드가 없으면 첫 카드로 간다. 새 수강권이거나 회수된 것이면 목록을
   * 다시 읽어 카드가 생기거나 사라졌을 때 한 번 더 맞춘다.
   */
  showPassId?: string;
  onOpen: (passId: string) => void;
}) {
  const width = useWindowDimensions().width - 2 * space.s16;
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const [scrolled, setScrolled] = useState(0);
  // 다시 읽어 장수가 줄었으면 마지막 카드다.
  const index = Math.min(scrolled, passes.length - 1);

  const show = (next: number) => {
    setScrolled(next);
    list.current?.scrollTo({ x: next * (width + GAP) });
  };

  const given = passes.findIndex(({ passId }) => passId === showPassId);
  const showGiven = useEffectEvent(() => {
    if (showPassId !== undefined) show(Math.max(given, 0));
  });
  useEffect(() => showGiven(), [given, showPassId]);

  return (
    <>
      <ScrollView
        ref={list}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={width + GAP}
        disableIntervalMomentum
        onMomentumScrollEnd={({ nativeEvent }) =>
          setScrolled(Math.round(nativeEvent.contentOffset.x / (width + GAP)))
        }
        contentContainerStyle={styles.cards}
      >
        {passes.map((pass) => (
          <View key={pass.passId} style={{ width }}>
            <PassCard {...getPassFace(pass, today)} onPress={() => onOpen(pass.passId)} />
          </View>
        ))}
      </ScrollView>
      <View style={styles.pager}>
        <IconButton
          icon="back"
          label="이전 수강권"
          background="surface"
          disabled={index === 0}
          onPress={() => show(index - 1)}
        />
        <Text weight={600} color="muted" style={styles.position}>
          {`${index + 1}/${passes.length}`}
        </Text>
        <IconButton
          icon="right"
          label="다음 수강권"
          background="surface"
          disabled={index === passes.length - 1}
          onPress={() => show(index + 1)}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  cards: { gap: GAP },
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s14,
  },
  position: { minWidth: 32, textAlign: 'center' },
});
