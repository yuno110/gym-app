import { ChevronLeft } from 'lucide-react'
import { useId } from 'react'
import { useParams } from 'react-router'
import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import { useCenterScope } from '@/access/scope'
import { useMember } from '@/api/shared-queries'
import { STATUS_CHIP } from '@/features/members/member-status'
import { DetailBack } from '@/frame/DetailBack'
import { periodLabel } from '@/lib/datetime'
import { passMark, type Pass } from '@/lib/pass-status'
import { phoneLabel } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { ListRow, RowLink } from '@/ui/ListRow'
import { SplitView } from '@/ui/SplitView'
import { leftLabel } from './pass-facts'
import { PassDetail } from './PassDetail'

/** AW-31 수강권 상세. 왼쪽은 그 회원의 수강권 목록이다. 회원 상세의 수강권에서 들어온다. */
export function PassDetailPage() {
  const { centerMemberId = '', passId = '' } = useParams()
  return <MemberPasses key={centerMemberId} centerMemberId={centerMemberId} passId={passId} />
}

function MemberPasses({ centerMemberId, passId }: { centerMemberId: string; passId: string }) {
  const memberPath = `/centers/${useCenterScope()?.centerId}/members/${centerMemberId}`
  const titleId = useId()
  // 수강권 한 건만 읽는 조회는 없다. 목록과 상세가 이 답 하나를 본다.
  const { data: member, isError, isFetching, refetch } = useMember(centerMemberId)
  return (
    <>
      <DetailBack to={memberPath} label="회원 상세로" />
      <SplitView
        titleId={titleId}
        detailLabel="수강권 상세"
        detailOpen
        list={
          <>
            <div className="flex flex-col gap-gym-12 border-b border-gym-line px-gym-20 py-gym-16">
              <ActionLink to={memberPath} tone="text" className="self-start border-x-0 px-0">
                <ChevronLeft aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20" />
                회원 상세로
              </ActionLink>
              <div className="flex flex-wrap items-center gap-x-gym-8 gap-y-gym-4">
                <h1 id={titleId} className={cn('min-w-0 text-gym-heading-20 font-extrabold', !member && 'sr-only')}>
                  {member?.name ?? '회원의 수강권'}
                </h1>
                {member && <Chip tone={STATUS_CHIP[member.status].tone}>{STATUS_CHIP[member.status].label}</Chip>}
              </div>
              {member && (
                <p className="text-gym-small-13 whitespace-nowrap text-gym-muted">{phoneLabel(member.phone)}</p>
              )}
            </div>
            {member?.passes && member.passes.length > 0 && (
              <ul inert={isFetching} className={cn(isFetching && 'opacity-50')}>
                {member.passes.map((pass) => (
                  <PassRow
                    key={pass.passId}
                    pass={pass}
                    today={member.today}
                    to={`${memberPath}/passes/${pass.passId}`}
                    current={pass.passId === passId}
                  />
                ))}
              </ul>
            )}
          </>
        }
        detail={
          <PassDetail
            // 다른 수강권으로 옮기면 앞 수강권의 확인창과 보던 탭을 버린다.
            key={passId}
            centerMemberId={centerMemberId}
            passId={passId}
            member={member}
            isFetching={isFetching}
            failed={isError && !isFetching}
            reload={() => void refetch({ cancelRefetch: false })}
            memberPath={memberPath}
          />
        }
      />
    </>
  )
}

type RowProps = { pass: Pass; today: CenterMember['today']; to: string; current: boolean }

function PassRow({ pass, today, to, current }: RowProps) {
  const mark = passMark(pass, today)
  return (
    <ListRow current={current} className="flex items-center gap-gym-12">
      <RowLink to={to} current={current} className="min-w-0 flex-1">
        <span className="block text-gym-body-16 font-bold">{pass.name}</span>
        <span className="block text-gym-small-13 whitespace-nowrap text-gym-muted">
          {periodLabel(pass.startsOn, pass.endsOn)}
        </span>
      </RowLink>
      <div className="flex shrink-0 flex-col items-end gap-gym-4">
        <span className="font-semibold whitespace-nowrap">{leftLabel(pass)}</span>
        {mark && <Chip tone={mark === '회수됨' ? 'warn' : 'plain'}>{mark}</Chip>}
      </div>
    </ListRow>
  )
}
