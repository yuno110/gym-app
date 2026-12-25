import { useEffect, useRef } from 'react'
import type { ActivityHistory } from '../../../../contracts/generated/admin/types.gen.js'
import { centerOf } from '../platform/accounts/account-text'
import type { useStaffCenters } from '../platform/centers/centers-queries'

type Records = { rows: ActivityHistory | undefined; isReading: boolean; isReadingMore: boolean }
type Centers = Pick<ReturnType<typeof useStaffCenters>, 'data' | 'isError' | 'isFetching' | 'refetch'>

/**
 * 활동 기록을 읽을 때마다, 다 읽은 뒤에 이름을 못 맞춘 센터가 있으면 센터 목록을 한 번 다시 읽는다. 앞서 읽은 목록에는
 * 그 뒤에 생긴 센터가 없다. 센터 목록을 읽을 때마다 활동 기록이 한 줄 늘므로, 다시 읽어도 없던 센터 때문에는 또 읽지 않는다.
 * 센터 목록을 읽지 못했으면 저절로 다시 시도하지 않고, 사용자가 기록을 다시 읽거나 이어 볼 때 함께 읽는다.
 */
export function useMissingCenters({ rows, isReading, isReadingMore }: Records, centers: Centers) {
  const isBusy = isReading || isReadingMore
  /** 기록을 읽었고 아직 이름을 맞춰 보지 않았다. */
  const waiting = useRef(false)
  /** 화면을 열며 읽은 것은 맞춰 보았다. */
  const opened = useRef(false)
  /** 이 센터 때문에 이미 다시 읽었다. */
  const tried = useRef(new Set<string>())

  useEffect(() => {
    if (isBusy) waiting.current = true
    // 읽는 중인 센터 목록에 그 센터가 있을 수 있다. 끝난 뒤에 맞춰 본다.
    if (isBusy || !waiting.current || centers.isFetching) return
    waiting.current = false
    const isFirst = !opened.current
    opened.current = true
    const missing = (rows ?? []).filter((it) => it.centerId !== null && !centerOf(it, centers.data)).map(({ centerId }) => centerId!)
    if (centers.isError ? isFirst : missing.every((id) => tried.current.has(id))) return
    for (const id of missing) tried.current.add(id)
    void centers.refetch({ cancelRefetch: false })
  }, [isBusy, rows, centers])
}
