import { useCenters } from '../../centers/centers-provider';
import { TabScreen } from '../../centers/tab-screen';
import { ClassBrowser } from '../../classes/class-browser';
import { ClassesClosed } from '../../classes/classes-closed';

/** 수업예약 탭 */
export default function BookingScreen() {
  const { center, query } = useCenters();
  return (
    <TabScreen title="수업예약" titleHidden>
      {center && query.data && center.canBrowseClasses && (
        <ClassBrowser key={center.centerId} center={center} today={query.data.today} />
      )}
      {center && !center.canBrowseClasses && <ClassesClosed center={center} />}
    </TabScreen>
  );
}
