import { useState } from 'react'
import type { Coach } from '../../../../contracts/generated/admin/types.gen.js'
import { permissionNames } from '@/access/permission-rules'
import type { Permission } from '@/access/permissions'
import { isSamePick } from './coach-body'

type Draft = {
  picked: Permission[]
  /** 고르기 시작한 때의 활성 여부와 권한. 다른 관리자가 이것을 바꿨으면 고른 것을 그 위에 얹지 않는다. */
  base: string
  /** 저장이 끝났다. 새로 읽을 때까지 고른 것을 저장된 것으로 보인다. */
  done: boolean
}

const baseOf = ({ active, permissions }: Coach) => `${active} ${permissionNames(permissions).join()}`

/**
 * 상세에서 고치는 권한. 비밀번호 초기화처럼 권한과 관계없는 변경으로 버전만 오른 때는 고른 것이 남는다.
 * 권한이나 활성 여부가 바뀌었으면 고른 것을 되돌리고 알린다(reverted).
 */
export function useCoachDraft(coach: Coach | undefined) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [reverted, setReverted] = useState(false)
  /** 되돌릴 때마다 다른 값. "함께 골랐어요"처럼 앞의 고르기에 달린 안내를 거둔다. */
  const [round, setRound] = useState(0)

  if (coach && draft && draft.base !== baseOf(coach)) {
    setDraft(null)
    setRound(round + 1)
    // 고른 대로 바뀌었으면 저장된 것이라 되돌린 것이 없다.
    setReverted(!isSamePick(draft.picked, coach.permissions))
  }

  const picked = draft?.picked ?? coach?.permissions ?? []
  const saved = draft?.done ? draft.picked : (coach?.permissions ?? [])
  return {
    picked,
    saved,
    dirty: !isSamePick(picked, saved),
    reverted,
    round,
    pick: (next: Permission[]) => {
      if (!coach) return
      setReverted(false)
      setDraft({ picked: next, base: baseOf(coach), done: false })
    },
    drop: () => {
      setDraft(null)
      setReverted(false)
      setRound(round + 1)
    },
    /** 저장하거나 재활성화했다. 고른 것이 없었으면 할 일이 없다. */
    finish: () => setDraft((now) => now && { ...now, done: true }),
  }
}

export type CoachDraft = ReturnType<typeof useCoachDraft>
