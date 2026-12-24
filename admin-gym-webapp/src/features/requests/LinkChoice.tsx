import { useId, type ReactNode } from 'react'
import type { LinkCandidates } from '../../../../contracts/generated/admin/types.gen.js'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { MARK } from '@/ui/box-look'
import { Chip } from '@/ui/Chip'
import { CandidateDetail } from './CandidateDetail'
import { candidateName, NEW_MEMBER } from './request-form'

type Candidate = LinkCandidates['candidates'][number]

type Props = {
  joinRequestId: string
  review: LinkCandidates
  /** 고른 예전 기록의 회원 ID나 NEW_MEMBER. 처음에는 없다. */
  pick: string | null
  onPick: (pick: string) => void
  /** 펼친 예전 기록 */
  open: string | null
  onOpen: (centerMemberId: string | null) => void
  /** 회원 조회 권한이 있어 예전 정보를 볼 수 있는지 */
  canOpen: boolean
}

/** 승인하면 어떻게 되는지. 경로는 서버가 정하고, restore일 때만 이어 줄 기록을 고른다. */
export function LinkChoice({ joinRequestId, review, pick, onPick, open, onOpen, canOpen }: Props) {
  const name = useId()
  const [first] = review.candidates
  switch (review.mode) {
    case 'new':
      return <p>새 회원으로 등록돼요.</p>
    case 'reconnect':
      return (
        <>
          <p>이 센터와 연결이 끊긴 같은 회원이에요. 예전 수강권과 예약 기록이 그대로 이어져요.</p>
          {first && (
            <div className="mt-gym-12 rounded-gym-16 border border-gym-line px-gym-16 py-gym-12">
              <p className="font-semibold">연결이 끊긴 회원 기록</p>
              <Matches candidate={first} />
            </div>
          )}
        </>
      )
    case 'restore':
      return (
        <>
          <p>휴대폰 번호가 같은 탈퇴 회원 기록이 있어요. 같은 사람인지 확인하고 하나를 골라 주세요.</p>
          <fieldset className="mt-gym-12 grid gap-gym-12">
            <legend className="sr-only">이어 줄 기록 고르기</legend>
            {review.candidates.map((candidate, index) => {
              const { centerMemberId } = candidate
              const isOpen = open === centerMemberId
              const picked = pick === centerMemberId
              return (
                <Option
                  key={centerMemberId}
                  group={name}
                  name={`${candidateName(index)}에 잇기`}
                  picked={picked}
                  onPick={() => onPick(centerMemberId)}
                  below={
                    canOpen && (
                      <>
                        <div className="px-gym-16 pb-gym-8">
                          <ActionButton
                            tone="text"
                            aria-expanded={isOpen}
                            aria-label={`${candidateName(index)}의 예전 정보 ${isOpen ? '접기' : '보기'}`}
                            onClick={() => onOpen(isOpen ? null : centerMemberId)}
                            className="px-0 aria-expanded:bg-transparent aria-expanded:text-gym-accent-text"
                          >
                            예전 정보 {isOpen ? '접기' : '보기'}
                          </ActionButton>
                        </div>
                        {isOpen && (
                          <div className="mx-gym-16 mb-gym-16 rounded-(--gym-space-12) border border-gym-line bg-gym-surface p-gym-16">
                            <CandidateDetail joinRequestId={joinRequestId} centerMemberId={centerMemberId} />
                          </div>
                        )}
                      </>
                    )
                  }
                >
                  <Matches candidate={candidate} picked={picked} />
                </Option>
              )
            })}
            <Option group={name} name="새 회원으로 등록" picked={pick === NEW_MEMBER} onPick={() => onPick(NEW_MEMBER)}>
              <span className="block text-gym-small-13 text-gym-muted">예전 기록과 수강권은 이어지지 않아요.</span>
            </Option>
          </fieldset>
        </>
      )
  }
}

type OptionProps = {
  group: string
  name: string
  picked: boolean
  onPick: () => void
  children: ReactNode
  below?: ReactNode
}

function Option({ group, name, picked, onPick, children, below }: OptionProps) {
  return (
    <div className={cn('rounded-gym-16 border-gym-control border-gym-disabled', picked && 'border-gym-accent bg-gym-accent-soft')}>
      <label className="relative flex cursor-pointer items-start gap-gym-10 px-gym-16 py-gym-12">
        <input type="radio" name={group} checked={picked} onChange={onPick} className={cn(MARK, 'mt-0.75')} />
        <span className="min-w-0">
          <span className="block font-semibold">{name}</span>
          {children}
        </span>
      </label>
      {below}
    </div>
  )
}

/** 신청자의 정보와 같은지. 고른 줄의 바탕과 "같음"의 바탕이 같은 색이라 그때는 희게 한다. */
function Matches({ candidate, picked }: { candidate: Candidate; picked?: boolean }) {
  const facts = [
    ['이름', candidate.nameMatches],
    ['생년월일', candidate.birthDateMatches],
  ] as const
  return (
    <span className="mt-gym-6 flex flex-wrap gap-gym-4">
      {facts.map(([fact, same]) => (
        <span key={fact} className={cn('contents', picked && same && '*:bg-gym-surface')}>
          <Chip tone={same ? 'accent' : 'warn'}>{`${fact} ${same ? '같음' : '다름'}`}</Chip>
        </span>
      ))}
    </span>
  )
}
