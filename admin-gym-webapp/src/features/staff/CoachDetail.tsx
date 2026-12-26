import { CircleAlert, RotateCw } from 'lucide-react'
import { useId } from 'react'
import { useCenterScope } from '@/access/scope'
import { errorHandling } from '@/api/errors'
import type { QueryFailure } from '@/api/queries'
import { askToLeave } from '@/forms/leave-state'
import { DetailBack } from '@/frame/DetailBack'
import { cn } from '@/lib/utils'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { IconButton } from '@/ui/IconButton'
import { StateBlock } from '@/ui/StateBlock'
import { TemporaryPasswordDialog } from '@/ui/TemporaryPasswordDialog'
import { UnseenPasswords } from '@/ui/UnseenPasswords'
import type { ShownPassword } from '@/ui/use-issued-password'
import { useScreenTitle } from '@/ui/use-screen-title'
import { CoachActions } from './CoachActions'
import { useCoach } from './staff-queries'
import { useCoachDraft } from './use-coach-draft'

type Props = {
  accountId: string
  /** 코치 목록의 주소 */
  base: string
  /** 방금 받은 임시 비밀번호. 코치를 만든 직후에는 생성 화면이 넘긴 것이 있다. */
  password: ShownPassword
}

/** 이 주소의 코치를 볼 수 없는지. 없는 계정, 다른 센터의 코치, 최고 관리자, 자기 자신은 서버가 똑같이 거절한다. */
const isMissing = ({ result }: QueryFailure) =>
  result.kind === 'rejected' && ['recheck-access', 'fix-input'].includes(errorHandling(result.code) ?? '')

/** AW-53 코치 상세. accountId를 key로 준다. */
export function CoachDetail({ accountId, base, password }: Props) {
  // 창이 열려 있는 동안 초점은 창에 있다. 닫으면 제목이 받는다.
  const titleRef = useScreenTitle(!password.dialog.issued)
  const { centerId } = useCenterScope()!
  const staleId = useId()
  const { data: coach, error, isFetching, refetch } = useCoach(accountId)
  const failed = error !== null && !isFetching
  const draft = useCoachDraft(coach)

  function reread() {
    // 누른 버튼이 사라지거나 묻는 창이 닫히므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    void refetch({ cancelRefetch: false })
  }

  return (
    <>
      <DetailBack to={base} label="코치 목록으로" />
      <header className={coach ? 'flex items-start justify-between gap-gym-12' : 'sr-only'}>
        <div
          className={cn(
            'flex min-h-gym-touch-min min-w-0 flex-1 flex-wrap items-center gap-x-gym-12 gap-y-gym-4',
            isFetching && 'opacity-50',
          )}
        >
          <h2
            ref={titleRef}
            tabIndex={-1}
            className="min-w-0 text-gym-heading-20 font-extrabold wrap-anywhere sm:text-gym-title-26"
          >
            {coach?.loginId ?? '코치 상세'}
          </h2>
          {coach && <Chip tone={coach.active ? 'accent' : 'plain'}>{coach.active ? '활성' : '비활성'}</Chip>}
        </div>
        {coach && (
          <IconButton
            tone="surface"
            icon={RotateCw}
            label="코치 상세 다시 읽기"
            onClick={() =>
              askToLeave(() => {
                draft.drop()
                reread()
              })
            }
          />
        )}
      </header>
      {/* 목록이 함께 보이는 폭에서는 목록 위에 있다. */}
      <div className="contents lg:hidden">
        <UnseenPasswords centerId={centerId} onRead={() => titleRef.current?.focus()} />
      </div>
      {!coach && (
        <div className="lg:grid lg:flex-1">
          {isFetching ? (
            <StateBlock kind="loading" title="코치 정보를 불러오고 있어요" />
          ) : error && isMissing(error) ? (
            <StateBlock
              kind="empty"
              icon={CircleAlert}
              title="이 코치를 볼 수 없어요"
              lines={['코치 목록에서 다시 확인해 주세요.']}
              action={<ActionLink to={base}>코치 목록으로</ActionLink>}
            />
          ) : (
            <StateBlock kind="error" title="코치 정보를 불러오지 못했어요" onRetry={reread} />
          )}
        </div>
      )}
      {coach && failed && <StateBlock kind="stale" id={staleId} onRetry={reread} />}
      {coach && isFetching && (
        <p role="status" className="sr-only">
          코치 정보를 불러오고 있어요
        </p>
      )}
      {coach && (
        <CoachActions
          coach={coach}
          draft={draft}
          isReading={isFetching}
          staleId={failed ? staleId : undefined}
          onReread={reread}
          showPassword={password.show}
          titleRef={titleRef}
        />
      )}
      <TemporaryPasswordDialog
        {...password.dialog}
        finalFocus={() => (password.goesToTitle() ? titleRef.current : false)}
      />
    </>
  )
}
