import { useState } from 'react'
import { listClassTypes } from '../../../contracts/generated/admin/sdk.gen.js'
import { useCenterQuery } from '../../src/api/queries'

/**
 * 센터를 조회하는 화면의 흉내. 진짜 센터 조회는 단계 2부터 있어 "아직 열지 않은 메뉴" 자리에 대신 끼운다.
 * 받은 글자와 적은 글자를 보여 센터나 화면을 바꿨을 때 무엇이 남는지 본다. 대시보드는 셋을 함께 읽는다.
 */
export function NotOpenPage({ name }: { name: string }) {
  const [memo, setMemo] = useState('')
  const parts = name === '대시보드' ? [1, 2, 3] : [1]
  return (
    <div>
      <h1>{name}</h1>
      <output>
        {parts.map((part) => (
          <Answer key={part} screen={name} part={part} />
        ))}
      </output>
      <input aria-label="메모" value={memo} onChange={(event) => setMemo(event.target.value)} />
    </div>
  )
}

/** 화면마다 다른 조회가 되게 화면 이름을 조건에 넣는다. */
function Answer({ screen, part }: { screen: string; part: number }) {
  const { data, isError } = useCenterQuery('classTypes', [screen, part], (options, centerId) =>
    listClassTypes({ ...options, path: { centerId } }),
  )
  return isError ? '실패' : (data?.map(({ name }) => name).join() ?? '읽는 중')
}
