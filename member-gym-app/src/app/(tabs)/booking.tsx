import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useCenters } from '../../centers/centers-provider';
import { TabScreen } from '../../centers/tab-screen';
import { ClassBrowser } from '../../classes/class-browser';
import type { NoticeText } from '../../classes/class-offer';
import { ClassesClosed } from '../../classes/classes-closed';
import { Notice } from '../../components/notice';

/** 수업예약 탭 */
export default function BookingScreen() {
  const { center, query } = useCenters();
  const [topKey, setTopKey] = useState('');
  // 예약하려는 사이 센터가 닫혔으면 닫힌 화면 위에 까닭을 알린다. 탭을 떠나면 지운다.
  const [ended, setEnded] = useState<{ centerId: string; notice: NoticeText } | null>(null);
  useFocusEffect(useCallback(() => () => setEnded(null), []));
  return (
    <TabScreen title="수업예약" titleHidden topKey={topKey}>
      {center && query.data && center.canBrowseClasses && (
        <ClassBrowser
          key={center.centerId}
          center={center}
          today={query.data.today}
          onTopNotice={setTopKey}
          onEnded={(notice) => setEnded(notice && { centerId: center.centerId, notice })}
        />
      )}
      {center && !center.canBrowseClasses && ended?.centerId === center.centerId && (
        <Notice {...ended.notice} />
      )}
      {center && !center.canBrowseClasses && <ClassesClosed center={center} />}
    </TabScreen>
  );
}
