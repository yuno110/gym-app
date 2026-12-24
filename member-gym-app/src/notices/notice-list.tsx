import { StyleSheet, View } from 'react-native';

import type { Announcements } from '../../../contracts/generated/member';
import { EmptyState } from '../components/empty-state';
import { ListRow } from '../components/list-row';
import { TextButton } from '../components/text-button';
import { koreanDateLabel } from '../dates/calendar';
import { memberQueries } from '../queries/app-queries';
import { space } from '../theme/sizes';

type Props = {
  /** 서버가 준 순서 그대로다. 고정이 먼저고 그다음은 최신순이다. */
  notices: Announcements;
  today: string;
  onOpen: (announcementId: string) => void;
};

/** 공지사항 탭의 목록. 한 줄에 제목, 등록일, 고정 표시가 있다. */
export function NoticeList({ notices, today, onOpen }: Props) {
  if (notices.length === 0) {
    return (
      <EmptyState
        icon="bellBig"
        title="등록된 공지가 없어요"
        action={<TextButton label="새로고침" onPress={memberQueries.readAgain} />}
      />
    );
  }
  return (
    <View accessibilityRole="list" accessibilityLabel="공지 목록" style={styles.list}>
      {notices.map(({ announcementId, title, publishedAt, isPinned }) => (
        <ListRow
          key={announcementId}
          title={title}
          description={koreanDateLabel(publishedAt, today)}
          chip={isPinned ? '고정' : undefined}
          onPress={() => onOpen(announcementId)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ list: { gap: space.s10 } });
