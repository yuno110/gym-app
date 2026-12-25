import { getActivity, listActivities } from '../../../../contracts/generated/admin/sdk.gen.js'
import { useCenterQuery } from '@/api/queries'
import { untilDateOf } from '@/lib/datetime'
import type { HistoryForm } from './history-form'

/** 고른 기간의 이력 전부. 최신순이다. 서버는 끝 날짜를 포함하지 않아 하루를 더해 보낸다. */
export const useActivities = ({ from, to, operation }: HistoryForm) =>
  useCenterQuery('activities', [from, to, operation], (options, centerId) =>
    listActivities({
      ...options,
      path: { centerId },
      query: { fromDate: from, untilDate: untilDateOf(to), ...(operation && { operation }) },
    }),
  )

/** 이력 한 건. 앱 관리자가 적은 사유와 전후 값은 최고 관리자와 앱 관리자에게만 온다. 없는 기록과 다른 센터의 기록은 똑같이 거절된다. */
export const useActivity = (eventId: string) =>
  useCenterQuery('activity', [eventId], (options, centerId) => getActivity({ ...options, path: { centerId, eventId } }), {
    returnTo: { path: 'history', need: 'history_read' },
  })
