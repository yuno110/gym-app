import { getCenterSettings } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { CenterSettings } from '../../../../contracts/generated/admin/types.gen.js'
import { useCenterSelection } from '@/access/center-selection'
import { useCenterQuery } from '@/api/queries'
import { queryClient, queryKeys } from '@/lib/query'
import { useSession } from '@/session/session'

/** 센터의 예약 규칙 다섯. 설정이 없는 센터는 빈 값이 아니라 실패로 온다. */
export const useCenterSettings = () =>
  useCenterQuery('centerSettings', [], (options, centerId) => getCenterSettings({ ...options, path: { centerId } }), {
    returnTo: { path: 'settings', need: 'head' },
  })

/** 방금 저장된 값을 현재값으로 둔다. 뒤이어 다시 읽다 실패해도 저장하기 전의 값이 현재값으로 보이지 않는다. */
export function keepSettings(centerId: string, settings: CenterSettings) {
  const { sessionNo } = useSession.getState()
  const { scopeNo } = useCenterSelection.getState()
  queryClient.setQueryData(queryKeys.center(sessionNo, scopeNo, centerId, 'centerSettings'), settings)
}
