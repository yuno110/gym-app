import { Plus, RotateCw, UsersRound } from 'lucide-react'
import { useId } from 'react'
import { useParams } from 'react-router'
import type { Coach } from '../../../../contracts/generated/admin/types.gen.js'
import { canWrite, useCenterScope } from '@/access/scope'
import { FormBar } from '@/forms/FormBar'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { IconButton } from '@/ui/IconButton'
import { ListHead } from '@/ui/ListHead'
import { ListRow, RowLink } from '@/ui/ListRow'
import { SplitView } from '@/ui/SplitView'
import { StateBlock } from '@/ui/StateBlock'
import { UnseenPasswords } from '@/ui/UnseenPasswords'
import { useIssuedPassword } from '@/ui/use-issued-password'
import { useScreenTitle } from '@/ui/use-screen-title'
import { permissionSummary } from './coach-form'
import { CoachDetail } from './CoachDetail'
import { CoachNewPage } from './CoachNewPage'
import { useCoaches } from './staff-queries'

/** AW-51 코치 목록, AW-52 코치 생성, AW-53 코치 상세. 세 주소가 이 화면 하나를 그린다. */
export function CoachesPage({ creating = false }: { creating?: boolean }) {
  const { centerId } = useCenterScope()!
  // 센터가 바뀌면 앞 센터에서 받은 임시 비밀번호도 함께 버린다.
  return <Coaches key={centerId} centerId={centerId} creating={creating} />
}

function Coaches({ centerId, creating }: { centerId: string; creating: boolean }) {
  const base = `/centers/${centerId}/coaches`
  const writable = canWrite(useCenterScope()!)
  const { accountId } = useParams()
  const password = useIssuedPassword(centerId)
  // 생성이나 상세의 주소로 열렸으면 초점은 그 제목이 받는다.
  const titleRef = useScreenTitle(!creating && accountId === undefined)
  const titleId = useId()
  const { data: coaches, isError, isFetching, refetch } = useCoaches()
  const failed = isError && !isFetching

  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  const create = <NewLink to={`${base}/new`} writable={writable} />
  return (
    <SplitView
      titleId={titleId}
      detailLabel={creating ? '코치 생성' : '코치 상세'}
      detailOpen={creating || accountId !== undefined}
      list={
        <>
          <ListHead
            titleId={titleId}
            titleRef={titleRef}
            title="코치 목록"
            count={coaches?.length ? `${coaches.length}명` : undefined}
            actions={
              <>
                <IconButton tone="neutral" icon={RotateCw} label="코치 목록 다시 읽기" onClick={reload} />
                <div className="contents max-sm:hidden">{create}</div>
              </>
            }
          >
            <UnseenPasswords centerId={centerId} onRead={() => titleRef.current?.focus()} />
            {coaches && failed && <StateBlock kind="stale" onRetry={retry} />}
          </ListHead>
          {!coaches && !failed && <StateBlock kind="loading" title="코치 목록을 불러오고 있어요" />}
          {!coaches && failed && <StateBlock kind="error" title="코치 목록을 불러오지 못했어요" onRetry={retry} />}
          {coaches?.length === 0 && (
            <StateBlock
              kind="empty"
              icon={UsersRound}
              title="등록된 코치가 없어요"
              lines={['코치 계정을 만들면 여기에 보여요.']}
            />
          )}
          {coaches && isFetching && (
            <p role="status" className="sr-only">
              코치 목록을 불러오고 있어요
            </p>
          )}
          {coaches && coaches.length > 0 && (
            <ul className={cn('max-sm:grid max-sm:gap-gym-8 max-sm:pb-gym-12', isFetching && 'opacity-50')}>
              {coaches.map((coach) => (
                <CoachRow key={coach.accountId} coach={coach} base={base} current={coach.accountId === accountId} />
              ))}
            </ul>
          )}
          <div className="contents sm:hidden">
            <FormBar>{create}</FormBar>
          </div>
        </>
      }
      detail={
        creating ? (
          <CoachNewPage base={base} onIssued={(issued, detail) => password.show(issued, 'issued', detail)} />
        ) : accountId ? (
          <CoachDetail key={accountId} accountId={accountId} base={base} password={password} />
        ) : (
          <div className="grid flex-1">
            <StateBlock
              kind="empty"
              icon={UsersRound}
              title="코치를 골라 주세요"
              lines={['목록에서 고르면 여기에 상세가 보여요.']}
            />
          </div>
        )
      }
    />
  )
}

/** 코치 생성으로 가는 버튼. 정지 센터의 최고 관리자에게는 막힌 채로 보이고 상단의 안내를 이유로 가리킨다. */
function NewLink({ to, writable }: { to: string; writable: boolean }) {
  const content = (
    <>
      <Plus aria-hidden="true" strokeWidth={1.8} className="-mt-gym-2 size-gym-icon-20" />
      코치 생성
    </>
  )
  return writable ? (
    <ActionLink to={to} tone="primary" className="max-sm:flex-1">
      {content}
    </ActionLink>
  ) : (
    <ActionButton tone="primary" blocked aria-describedby={SUSPENDED_NOTE_ID} className="max-sm:flex-1">
      {content}
    </ActionButton>
  )
}

function CoachRow({ coach, base, current }: { coach: Coach; base: string; current: boolean }) {
  const { accountId, loginId, active, permissions } = coach
  return (
    <ListRow current={current} className="flex items-start justify-between gap-gym-12 sm:items-center">
      <div className="min-w-0 flex-1">
        <RowLink
          to={`${base}/${accountId}`}
          current={current}
          className="block text-gym-body-16 font-bold wrap-anywhere"
        >
          {loginId}
        </RowLink>
        <span className="block text-gym-small-13 text-gym-muted">{permissionSummary(permissions)}</span>
      </div>
      <Chip tone={active ? 'accent' : 'plain'}>{active ? '활성' : '비활성'}</Chip>
    </ListRow>
  )
}
