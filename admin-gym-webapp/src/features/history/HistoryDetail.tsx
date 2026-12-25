import type { RefObject } from 'react'
import type { ActivityDetail } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { useCenterScope, type CenterScope } from '@/access/scope'
import { ActionLink } from '@/ui/ActionLink'
import { FactGrid, type Fact } from '@/ui/FactGrid'
import { StateBlock } from '@/ui/StateBlock'
import { changesOf } from './activity-changes'
import { useActivity } from './history-queries'
import { actorDetail, targetName } from './operations'

/** 펼친 한 건. 펼칠 때 읽고, 서버가 준 것만 보인다. */
export function HistoryDetail({ eventId, openerRef }: { eventId: string; openerRef: RefObject<HTMLElement | null> }) {
  const center = useCenterScope()!
  const { data, isError, isFetching, refetch } = useActivity(eventId)
  const failed = isError && !isFetching

  function retry() {
    // 누른 버튼이 사라지므로 초점을 줄에 둔다.
    openerRef.current?.focus({ preventScroll: true })
    void refetch({ cancelRefetch: false })
  }

  if (!data) {
    return failed ? (
      <StateBlock kind="error" title="자세한 내용을 불러오지 못했어요" onRetry={retry} inPanel />
    ) : (
      <StateBlock kind="loading" title="자세한 내용을 불러오고 있어요" inPanel />
    )
  }
  const link = linkOf(data, center)
  return (
    <div className="flex flex-col gap-gym-16 sm:rounded-gym-16 sm:bg-gym-bg sm:px-gym-20 sm:py-gym-16">
      {failed && <StateBlock kind="stale" onRetry={retry} />}
      <FactGrid fit facts={factsOf(data)} />
      {link && (
        <div>
          <ActionLink to={link.to}>{link.name}</ActionLink>
        </div>
      )}
    </div>
  )
}

function factsOf(activity: ActivityDetail): Fact[] {
  const { targetType, targetLabel, memberName } = activity
  const type = targetName(targetType)
  const facts: Fact[] = [
    { name: '처리자', lines: [actorDetail(activity)] },
    targetLabel ? { name: type, lines: [targetLabel] } : { name: '대상', lines: [type] },
  ]
  if (memberName) facts.push({ name: '회원', lines: [memberName] })
  // 코치에게는 사유와 전후 값이 오지 않고, 직원이 한 일에는 누구에게도 오지 않는다. 온 것만 그린다.
  if ('reason' in activity && activity.reason) facts.push({ name: '사유', lines: [activity.reason] })
  return [...facts, ...changesOf(activity)]
}

/** 최고 관리자가 대상인 일에는 열 코치 화면이 없다. */
const ON_COACH: readonly string[] = [
  'issue_coach', 'replace_coach_permissions', 'reset_coach', 'deactivate_coach', 'reactivate_coach',
]

/** 대상의 화면으로 가는 길. 볼 수 있을 때만 ID가 오고, 그 화면의 권한도 있어야 한다. */
function linkOf({ operation, targetType, targetId, targetLabel }: ActivityDetail, center: CenterScope) {
  if (!targetId) return null
  const base = `/centers/${center.centerId}`
  if (targetType === 'class' && allows(center, 'schedule_read')) {
    // 이름의 끝에 시작 일시가 있다. 왼쪽 일정도 그날로 연다. 없으면 오늘의 일정이다.
    const date = targetLabel && / · (\d{4}-\d{2}-\d{2}) \d{2}:\d{2}$/.exec(targetLabel)?.[1]
    return { name: '수업 보기', to: `${base}/classes/${targetId}${date ? `?date=${date}` : ''}` }
  }
  if (targetType === 'account' && ON_COACH.includes(operation) && allows(center, 'head')) {
    return { name: '코치 보기', to: `${base}/coaches/${targetId}` }
  }
  if (targetType === 'announcement' && allows(center, 'notice_read')) {
    return { name: '공지 보기', to: `${base}/notices/${targetId}` }
  }
  if (targetType === 'classTemplate' && allows(center, 'class_manage')) {
    return { name: '템플릿 보기', to: `${base}/class-templates/${targetId}/edit` }
  }
  return null
}
