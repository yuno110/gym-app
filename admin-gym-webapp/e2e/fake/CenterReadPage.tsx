import { useState } from 'react'
import { listClassTypes } from '../../../contracts/generated/admin/sdk.gen.js'
import { useCenterQuery } from '../../src/api/queries'

/**
 * 센터를 조회하는 화면의 흉내. 진짜 센터 조회는 단계 2부터 있어 "아직 열지 않은 메뉴" 자리에 대신 끼운다.
 * 받은 글자와 적은 글자를 보여 센터를 바꿨을 때 무엇이 남는지 본다.
 */
export function NotOpenPage() {
  const [memo, setMemo] = useState('')
  const { data, isError } = useCenterQuery('staffCenters', [], (options, centerId) =>
    listClassTypes({ ...options, path: { centerId } }),
  )
  return (
    <div>
      <h1>센터 조회</h1>
      <output>{isError ? '실패' : (data?.map(({ name }) => name).join() ?? '읽는 중')}</output>
      <input aria-label="메모" value={memo} onChange={(event) => setMemo(event.target.value)} />
    </div>
  )
}
