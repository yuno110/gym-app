import { useState } from 'react';

import { useCenters } from '../../centers/centers-provider';
import { TabScreen } from '../../centers/tab-screen';
import { ClassBrowser } from '../../classes/class-browser';
import { ClassesClosed } from '../../classes/classes-closed';

/** 수업예약 탭 */
export default function BookingScreen() {
  const { center, query } = useCenters();
  const [topKey, setTopKey] = useState('');
  return (
    <TabScreen title="수업예약" titleHidden topKey={topKey}>
      {center && query.data && center.canBrowseClasses && (
        <ClassBrowser
          key={center.centerId}
          center={center}
          today={query.data.today}
          onTopNotice={setTopKey}
        />
      )}
      {center && !center.canBrowseClasses && <ClassesClosed center={center} />}
    </TabScreen>
  );
}
