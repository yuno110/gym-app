import { ChevronDown, RotateCw, Search, UserRound } from 'lucide-react'
import { useId, useState } from 'react'
import { useParams } from 'react-router'
import type { MemberList } from '../../../../contracts/generated/admin/types.gen.js'
import { useCenterScope } from '@/access/scope'
import { errorHandling } from '@/api/errors'
import { DetailBack } from '@/frame/DetailBack'
import { phoneLabel } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { Chip } from '@/ui/Chip'
import { IconButton } from '@/ui/IconButton'
import { ListHead } from '@/ui/ListHead'
import { ListRow, RowLink } from '@/ui/ListRow'
import { Paged } from '@/ui/Paged'
import { SearchField } from '@/ui/SearchField'
import { SplitView } from '@/ui/SplitView'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { looksForAllActive, STATUS_OPTIONS, useMemberSearch, type MemberStatus } from './member-search'
import { STATUS_CHIP } from './member-status'
import { MemberDetail } from './MemberDetail'
import { useMembers } from './members-queries'

const PAGE_SIZE = 50

/** AW-12 회원 목록과 AW-13 회원 상세. 두 주소가 이 화면 하나를 그린다. */
export function MembersPage() {
  const { centerMemberId } = useParams()
  const base = `/centers/${useCenterScope()?.centerId}/members`
  // 상세의 주소로 열렸으면 초점은 상세의 제목이 받는다.
  const titleRef = useScreenTitle(centerMemberId === undefined)
  const [titleId, staleId, problemId] = [useId(), useId(), useId()]
  const { fields, statuses, query, toggleStatus, clearText } = useMemberSearch()
  const { body, noStatus, badDigits } = query
  const { data, error, isError, isFetching, refetch } = useMembers(body)

  const failed = isError && !isFetching
  const refused = failed && error.result.kind === 'rejected' && errorHandling(error.result.code) === 'fix-input'
  const members = body && !refused ? data : undefined
  const unread = body !== null && !members && failed && !refused
  // 조건을 바꿔 다시 찾는 동안에는 상세 자리의 안내를 그대로 둔다.
  const [everRead, setEverRead] = useState(false)
  if (data && !everRead) setEverRead(true)

  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  const nobodyYet = body !== null && members?.length === 0 && looksForAllActive(body)
  const canClear = fields.one.value !== ''

  return (
    <>
      {centerMemberId && <DetailBack to={base} label="회원 목록으로" />}
      <SplitView
        titleId={titleId}
        detailLabel="회원 상세"
        detailOpen={centerMemberId !== undefined}
        list={
          <>
            <ListHead
              titleId={titleId}
              titleRef={titleRef}
              title="회원 목록"
              count={members?.length ? `${members.length}명` : undefined}
              actions={
                <IconButton
                  tone="neutral"
                  icon={RotateCw}
                  label="회원 목록 다시 읽기"
                  blocked={!body}
                  aria-describedby={body ? undefined : problemId}
                  onClick={reload}
                />
              }
            >
              <Filters fields={fields} statuses={statuses} onToggleStatus={toggleStatus} />
              {badDigits && (
                <p role="alert" className="text-gym-label-14 font-semibold text-gym-warn">
                  숫자만 12자리까지 입력해 주세요.
                </p>
              )}
              {members && failed && <StateBlock kind="stale" id={staleId} onRetry={retry} />}
            </ListHead>

            {!body && (
              <div id={problemId}>
                <StateBlock
                  kind="empty"
                  icon={Search}
                  title={noStatus ? '상태를 하나 이상 골라 주세요' : '검색 조건을 고쳐 주세요'}
                />
              </div>
            )}
            {refused && (
              <div role="alert">
                <StateBlock kind="empty" icon={Search} title="검색 조건을 고쳐 주세요" />
              </div>
            )}
            {body && !members && !failed && <StateBlock kind="loading" title="회원 목록을 불러오고 있어요" />}
            {unread && <StateBlock kind="error" title="회원 목록을 불러오지 못했어요" onRetry={retry} />}
            {nobodyYet && (
              <StateBlock
                kind="empty"
                icon={UserRound}
                title="아직 등록된 회원이 없어요"
                lines={['등록 신청을 승인하면 여기에 보여요.']}
              />
            )}
            {members?.length === 0 && !nobodyYet && (
              <StateBlock
                kind="empty"
                icon={Search}
                title="조건에 맞는 회원이 없어요"
                lines={['이름, 번호, 상태를 다시 확인해 주세요.']}
                action={canClear && <ActionButton onClick={clearText}>검색 지우기</ActionButton>}
              />
            )}
            {members && isFetching && (
              <p role="status" className="sr-only">
                회원 목록을 불러오고 있어요
              </p>
            )}
            {members && members.length > 0 && (
              // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
              <div inert={isFetching} className={cn(isFetching && 'opacity-50')}>
                <Paged
                  items={members}
                  size={PAGE_SIZE}
                  resetKey={JSON.stringify(body)}
                  moreLabel={(count) => `${count}명 더 보기`}
                >
                  {(shown) => (
                    <ul className="max-sm:grid max-sm:gap-gym-8">
                      {shown.map((member) => (
                        <MemberRow
                          key={member.centerMemberId}
                          member={member}
                          to={`${base}/${member.centerMemberId}`}
                          current={member.centerMemberId === centerMemberId}
                        />
                      ))}
                    </ul>
                  )}
                </Paged>
              </div>
            )}
          </>
        }
        detail={
          centerMemberId ? (
            <MemberDetail key={centerMemberId} memberId={centerMemberId} />
          ) : (
            everRead &&
            !unread &&
            !nobodyYet && (
              <div className="grid flex-1">
                <StateBlock
                  kind="empty"
                  icon={UserRound}
                  title="회원을 골라 주세요"
                  lines={['목록에서 고르면 여기에 상세가 보여요.']}
                />
              </div>
            )
          )
        }
      />
    </>
  )
}

type FiltersProps = Pick<ReturnType<typeof useMemberSearch>, 'fields' | 'statuses'> & {
  onToggleStatus: (status: MemberStatus) => void
}

/** 검색 칸과 상태 고르기. 휴대폰은 칸이 하나이고 상태를 버튼으로 펼친다. */
function Filters({ fields, statuses, onToggleStatus }: FiltersProps) {
  const [open, setOpen] = useState(false)
  const statusesId = useId()
  const chosen = STATUS_OPTIONS.filter(([status]) => statuses.includes(status)).map(([, name]) => name)
  return (
    <>
      <div className="flex gap-gym-8">
        <div className="min-w-0 flex-1 max-sm:hidden">
          <SearchField label="이름으로 찾기" placeholder="이름" search={fields.name} />
        </div>
        <div className="min-w-0 flex-1 max-sm:hidden">
          <SearchField label="휴대폰 번호로 찾기" placeholder="휴대폰 번호" inputMode="numeric" search={fields.phone} />
        </div>
        <div className="min-w-0 flex-1 sm:hidden">
          <SearchField label="이름이나 번호로 찾기" placeholder="이름이나 번호" search={fields.one} />
        </div>
        <ActionButton
          tone="text"
          aria-expanded={open}
          aria-controls={statusesId}
          // 보이는 글이 버튼의 이름이고, 고른 상태가 여럿이거나 없을 때 무엇인지는 설명으로 읽힌다.
          aria-description={`상태 고르기, 지금은 ${chosen.join(', ') || '없음'}`}
          onClick={() => setOpen(!open)}
          className="border-gym-surface bg-gym-surface px-3.5 text-gym-label-14 text-gym-text hover:bg-gym-surface hover:text-gym-text active:border-gym-fill-pressed active:bg-gym-fill-pressed aria-expanded:bg-gym-surface aria-expanded:text-gym-text sm:hidden"
        >
          <span>
            <span className="font-normal text-gym-muted">상태</span> {chosen.length === 1 ? chosen[0] : `${chosen.length}개`}
          </span>
          <ChevronDown aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-16" />
        </ActionButton>
      </div>
      <fieldset
        id={statusesId}
        className={cn(
          'flex flex-wrap items-center gap-x-gym-16 max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:px-gym-16 max-sm:py-gym-8',
          !open && 'max-sm:hidden',
        )}
      >
        {/* 띄우면 legend도 다른 칸과 한 줄에 놓인다. */}
        <legend className="float-left text-gym-label-14 font-bold max-sm:w-full max-sm:pt-gym-4">상태</legend>
        {STATUS_OPTIONS.map(([status, name]) => (
          <label
            key={status}
            className="relative inline-flex min-h-8 cursor-pointer items-center gap-gym-8 text-gym-label-14 max-sm:min-h-gym-touch-min"
          >
            {/* 줄 높이는 그대로 두고 누르는 영역만 이름까지 44px로 넓힌다. */}
            <input
              type="checkbox"
              checked={statuses.includes(status)}
              onChange={() => onToggleStatus(status)}
              className="size-4.5 shrink-0 cursor-pointer accent-gym-accent after:absolute after:inset-x-0 after:inset-y-0 sm:after:-inset-y-1.5"
            />
            {name}
          </label>
        ))}
      </fieldset>
    </>
  )
}

function MemberRow({ member, to, current }: { member: MemberList[number]; to: string; current: boolean }) {
  const { name, phone, birthDate, status } = member
  const { tone, label } = STATUS_CHIP[status]
  return (
    <ListRow current={current} className="flex items-center gap-gym-12">
      <RowLink to={to} current={current} className="min-w-0 flex-1">
        <span className="block text-gym-body-16 font-bold">{name}</span>
        <span className="block text-gym-small-13 text-gym-muted">
          <span className="whitespace-nowrap">{phoneLabel(phone)}</span>
          {' · '}
          <span className="whitespace-nowrap">{birthDate}</span>
        </span>
      </RowLink>
      {/* 고른 줄의 바탕과 "등록됨"의 바탕이 같은 색이라 표시를 희게 한다. */}
      <div className={cn('flex', current && status === 'active' && 'lg:*:bg-gym-surface')}>
        <Chip tone={tone}>{label}</Chip>
      </div>
    </ListRow>
  )
}
