import { RotateCw } from 'lucide-react'
import { useId } from 'react'
import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import { genderLabel } from '@/lib/gender'
import { phoneLabel } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { Chip } from '@/ui/Chip'
import { IconButton } from '@/ui/IconButton'
import { Notice } from '@/ui/Notice'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { BookingList } from './BookingList'
import { STATUS_CHIP } from './member-status'
import { useMember } from './members-queries'
import { PassList } from './PassList'

/** AW-13 회원 상세의 조회. 수강권 등록은 3-5, 대리 취소는 4-2, 수강권 상세로 가는 길은 5-1에서 붙인다. */
export function MemberDetail({ memberId }: { memberId: string }) {
  // 제목은 읽는 동안에도 있다. 회원을 고르면 바로 초점을 받고, 이름이 온 뒤에 초점을 다시 옮기지 않는다.
  const titleRef = useScreenTitle()
  const staleId = useId()
  const { data: member, isError, isFetching, refetch } = useMember(memberId)
  const failed = isError && !isFetching

  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  return (
    <>
      <header className={member ? 'flex items-start justify-between gap-gym-12' : 'sr-only'}>
        <div className={cn('flex min-w-0 flex-1 flex-col gap-gym-4 pt-gym-4', isFetching && 'opacity-50')}>
          <div className="flex flex-wrap items-center gap-x-gym-12 gap-y-gym-4">
            <h2
              ref={titleRef}
              tabIndex={-1}
              className="text-gym-heading-20 font-extrabold text-balance sm:text-gym-title-26"
            >
              {member?.name ?? '회원 상세'}
            </h2>
            {member && <Chip tone={STATUS_CHIP[member.status].tone}>{STATUS_CHIP[member.status].label}</Chip>}
          </div>
          {member && <Facts member={member} />}
        </div>
        {member && <IconButton tone="surface" icon={RotateCw} label="회원 상세 다시 읽기" onClick={reload} />}
      </header>
      {!member && (
        <div className="lg:grid lg:flex-1">
          {failed ? (
            <StateBlock kind="error" title="회원 정보를 불러오지 못했어요" onRetry={retry} />
          ) : (
            <StateBlock kind="loading" title="회원 정보를 불러오고 있어요" />
          )}
        </div>
      )}
      {member && failed && <StateBlock kind="stale" id={staleId} onRetry={retry} />}
      {member && isFetching && (
        <p role="status" className="sr-only">
          회원 정보를 불러오고 있어요
        </p>
      )}
      {member && (
        // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
        <div inert={isFetching} className={cn('flex flex-col gap-gym-12 sm:gap-gym-20', isFetching && 'opacity-50')}>
          {member.status !== 'active' && (
            <Notice
              tone="surface"
              title={member.status === 'withdrawn' ? '탈퇴한 시점의 정보예요' : '연결이 끊긴 시점의 정보예요'}
            >
              <p>그 뒤에 바뀐 이름이나 번호는 보이지 않아요.</p>
            </Notice>
          )}
          {/* 수강권 조회 권한이 없으면 passes가 없다. 수강권이 없는 것(빈 배열)과 다르다. */}
          {member.passes && <PassList passes={member.passes} today={member.today} />}
          <BookingList bookings={member.bookings} passes={member.passes} today={member.today} />
        </div>
      )}
    </>
  )
}

function Facts({ member: { phone, birthDate, gender } }: { member: CenterMember }) {
  const facts = [
    ['휴대폰 번호', phoneLabel(phone)],
    ['생년월일', birthDate],
    ['성별', genderLabel(gender)],
  ] as const
  return (
    <dl className="flex flex-wrap gap-x-gym-20 gap-y-gym-4">
      {facts.map(([name, value]) => (
        <div key={name}>
          <dt className="inline text-gym-muted">{name}</dt>{' '}
          <dd className="inline font-semibold whitespace-nowrap">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
