import { Plus } from 'lucide-react'
import { useId } from 'react'
import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { commandWords } from '@/command/command-words'
import { useCommandBlock } from '@/command/use-command'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { periodLabel } from '@/lib/datetime'
import { passMark, type Pass } from '@/lib/pass-status'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { RowLink } from '@/ui/ListRow'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'

const ISSUE = commandWords('등록')

type Props = { member: Pick<CenterMember, 'centerMemberId' | 'status' | 'today'>; passes: Pass[] }

/** 회원 상세의 수강권 구역. 수강권 조회 권한이 있어 passes가 온 때만 그린다. */
export function PassList({ member, passes }: Props) {
  const center = useCenterScope()!
  const { centerId } = center
  const { centerMemberId, today } = member
  const [inactiveId, lostId] = [useId(), useId()]
  const block = useCommandBlock({ operation: 'issue_pass', centerId, input: { centerMemberId } })
  const canIssue = allows(center, 'pass_manage')
  const inactive = canIssue && member.status !== 'active'
  const lost = canIssue && block === 'unknown'
  const whyId = !canWrite(center) ? SUSPENDED_NOTE_ID : inactive ? inactiveId : lost ? lostId : undefined
  const face = (
    <>
      <Plus aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20" />
      수강권 등록
    </>
  )
  return (
    <Panel
      title="수강권"
      aria-label="수강권"
      aside={
        canIssue &&
        (block === 'running' ? (
          <ActionButton tone="primary" busy>
            {ISSUE.running}
          </ActionButton>
        ) : whyId ? (
          <ActionButton tone="primary" blocked aria-describedby={whyId}>
            {face}
          </ActionButton>
        ) : (
          <ActionLink tone="primary" to={`/centers/${centerId}/members/${centerMemberId}/passes/new`}>
            {face}
          </ActionLink>
        ))
      }
    >
      {inactive && (
        <p id={inactiveId} className="text-gym-label-14 text-gym-muted">
          등록된 회원에게만 수강권을 등록할 수 있어요.
        </p>
      )}
      {/* 새 수강권이 보여도 화면이 풀어 주지 않는다. 늘었는지는 사람이 본다. */}
      {lost && (
        <Notice id={lostId} tone="warn" title={`${ISSUE.unknown}. ${ISSUE.doNotRepeat}`}>
          <p>아래에 새 수강권이 보이는지 확인해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.</p>
        </Notice>
      )}
      {passes.length === 0 ? (
        <p className="text-gym-muted max-sm:pt-gym-8 sm:py-gym-12">등록된 수강권이 없어요.</p>
      ) : (
        <ul className="mt-gym-12 grid gap-gym-12 sm:grid-cols-[repeat(auto-fit,minmax(--spacing(65),1fr))]">
          {passes.map((pass) => (
            <PassCard
              key={pass.passId}
              pass={pass}
              today={today}
              to={`/centers/${centerId}/members/${centerMemberId}/passes/${pass.passId}`}
            />
          ))}
        </ul>
      )}
    </Panel>
  )
}

/** 카드 어디를 눌러도 수강권 상세가 열린다. */
function PassCard({ pass, today, to }: { pass: Pass; today: string; to: string }) {
  const { name, kind, startsOn, endsOn, remainingUses, totalUses } = pass
  const mark = passMark(pass, today)
  return (
    <li className="relative flex min-w-0 flex-col gap-gym-12 rounded-gym-16 border border-gym-line p-gym-16">
      <div className="flex min-h-6 items-center justify-between gap-gym-8">
        <RowLink to={to} current={false} className="min-w-0 text-gym-body-16 font-bold after:rounded-gym-16">
          {name}
        </RowLink>
        {mark && <Chip tone={mark === '회수됨' ? 'warn' : 'plain'}>{mark}</Chip>}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-gym-8 gap-y-gym-12">
        <div className="text-gym-small-13 text-gym-muted">
          <p>{kind === 'count' ? '횟수제' : '기간제'}</p>
          <p className="whitespace-nowrap">{periodLabel(startsOn, endsOn)}</p>
        </div>
        <p className="ml-auto leading-7 font-semibold whitespace-nowrap">
          {remainingUses === null || totalUses === null ? (
            '무제한'
          ) : (
            <>
              <strong className="text-gym-heading-20 font-extrabold">{remainingUses}</strong> / {totalUses}회 남음
            </>
          )}
        </p>
      </div>
    </li>
  )
}
