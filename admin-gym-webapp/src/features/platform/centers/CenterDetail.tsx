import { CircleAlert, RotateCw } from 'lucide-react'
import { useId, type ReactNode, type RefObject } from 'react'
import type { PlatformCenter } from '../../../../../contracts/generated/admin/types.gen.js'
import { useEnterCenter } from '@/access/use-enter-center'
import { DetailBack } from '@/frame/DetailBack'
import { isPlatformReady } from '@/frame/menu'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Bullet, BulletList } from '@/ui/BulletList'
import { Chip } from '@/ui/Chip'
import { FactGrid } from '@/ui/FactGrid'
import { IconButton } from '@/ui/IconButton'
import { Panel } from '@/ui/Panel'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { headOf, type CenterHead } from './center-head'
import { suspendLimits, WORDS } from './center-state'
import { CENTERS, stateName, textOf } from './center-text'
import { CenterStateDialog } from './CenterStateDialog'
import { isMissing, usePlatformCenter, useStaffAccounts } from './centers-queries'
import { useCenterState } from './use-center-state'

/** 계정 화면의 메뉴 path */
const ACCOUNTS = 'accounts'

export const MissingCenter = () => (
  <StateBlock
    kind="empty"
    icon={CircleAlert}
    title="이 센터를 볼 수 없어요"
    lines={['센터 목록에서 다시 확인해 주세요.']}
    action={<ActionLink to={CENTERS}>센터 목록으로</ActionLink>}
  />
)

/** AW-72 센터 상세. centerId를 key로 준다. 목록에서 받은 값을 믿지 않고 새로 읽는다. */
export function CenterDetail({ centerId }: { centerId: string }) {
  const titleRef = useScreenTitle()
  const staleId = useId()
  const enter = useEnterCenter()
  const { data: center, error, isFetching, refetch } = usePlatformCenter(centerId)
  const accounts = useStaffAccounts()
  const failed = error !== null && !isFetching
  const blockedBy = failed ? staleId : undefined
  const head = center && accounts.data && !accounts.isError ? headOf(center, accounts.data) : undefined

  function reread() {
    // 누른 버튼이 사라질 수 있으므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    void refetch({ cancelRefetch: false })
    void accounts.refetch({ cancelRefetch: false })
  }

  return (
    <>
      <DetailBack to={CENTERS} label="센터 목록으로" />
      <header className={center ? 'flex flex-wrap items-start justify-between gap-x-gym-12 gap-y-gym-8' : 'sr-only'}>
        <div className={cn('flex min-w-0 flex-[1_1_240px] flex-col gap-gym-4 pt-gym-4', isFetching && 'opacity-50')}>
          <h2
            ref={titleRef}
            tabIndex={-1}
            className="text-gym-heading-20 font-extrabold text-balance wrap-anywhere sm:text-gym-title-26"
          >
            {center?.name ?? '센터 상세'}
          </h2>
          {center && (
            <div className="flex flex-wrap gap-gym-4">
              <Chip tone={center.centerStatus === 'active' ? 'accent' : 'warn'}>{stateName(center.centerStatus)}</Chip>
              {head?.kind !== 'mismatch' && (
                <Chip tone="surface">{center.headIssued ? '최고 관리자 발급됨' : '최고 관리자 미발급'}</Chip>
              )}
            </div>
          )}
        </div>
        {center && (
          <div className="flex items-center gap-gym-8 max-sm:w-full">
            <IconButton tone="surface" icon={RotateCw} label="센터 상세 다시 읽기" onClick={reread} />
            <ActionButton
              tone="primary"
              blocked={blockedBy !== undefined || isFetching}
              aria-describedby={blockedBy}
              onClick={() => enter(center)}
              className="max-sm:flex-1"
            >
              센터 들어가기
            </ActionButton>
          </div>
        )}
      </header>
      {!center && (
        <div className="grid flex-1">
          {isFetching ? (
            <StateBlock kind="loading" title="센터 정보를 불러오고 있어요" />
          ) : error && isMissing(error) ? (
            <MissingCenter />
          ) : (
            <StateBlock kind="error" title="센터 정보를 불러오지 못했어요" onRetry={reread} />
          )}
        </div>
      )}
      {center && failed && <StateBlock kind="stale" id={staleId} onRetry={reread} />}
      {center && isFetching && (
        <p role="status" className="sr-only">
          센터 정보를 불러오고 있어요
        </p>
      )}
      {center && (
        // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
        <div inert={isFetching} className={cn('flex flex-col gap-gym-12 sm:gap-gym-20 lg:flex-1', isFetching && 'opacity-50')}>
          <Panel
            title="기본 정보"
            aria-label="기본 정보"
            aside={<ActionLink to={`${CENTERS}/${centerId}/edit`}>기본 정보 수정</ActionLink>}
          >
            <FactGrid
              facts={[
                { name: '주소', lines: [textOf(center.address)] },
                { name: '전화번호', lines: [textOf(center.phone)] },
                { name: '운영 시간', lines: [textOf(center.openingHours)] },
                { name: '소개', lines: [textOf(center.description)] },
              ]}
            />
          </Panel>
          <Panel title="최고 관리자" aria-label="최고 관리자">
            <HeadAccount
              centerId={centerId}
              head={head}
              isReading={accounts.isFetching}
              isSure={!failed}
              onReread={(kind) => {
                titleRef.current?.focus()
                if (kind === 'mismatch') void refetch({ cancelRefetch: false })
                void accounts.refetch({ cancelRefetch: false })
              }}
            />
          </Panel>
          {center.centerStatus === 'suspended' && (
            <Panel title="정지 중에 할 수 있는 일" aria-label="정지 중에 할 수 있는 일">
              <BulletList>
                {suspendLimits(center.headIssued).map((line) => (
                  <Bullet key={line}>{line}</Bullet>
                ))}
              </BulletList>
            </Panel>
          )}
          <StateChange center={center} staleId={blockedBy} titleRef={titleRef} />
        </div>
      )}
    </>
  )
}

type HeadProps = {
  centerId: string
  /** 계정 목록을 아직 읽지 못했으면 없다. */
  head: CenterHead | undefined
  /** 계정 목록을 읽는 중 */
  isReading: boolean
  /** 센터 상세가 새로 읽은 값인지. 아니면 계정이나 발급으로 보내지 않는다. */
  isSure: boolean
  onReread: (kind: 'accounts' | 'mismatch') => void
}

/**
 * 최고 관리자 줄. 발급 여부와 계정 목록이 맞을 때만 계정 상세나 발급으로 잇는다.
 * 두 화면은 7-3에서 만든다. menu.ts에서 켜면 링크가 저절로 나온다.
 */
function HeadAccount({ centerId, head, isReading, isSure, onReread }: HeadProps) {
  if (isReading && (!head || head.kind === 'mismatch')) {
    return <p role="status" className="text-gym-muted">최고 관리자 계정을 불러오고 있어요</p>
  }
  if (!head) {
    return (
      <HeadProblem title="최고 관리자 계정을 불러오지 못했어요" onReread={() => onReread('accounts')}>
        잠시 뒤 다시 시도해 주세요.
      </HeadProblem>
    )
  }
  switch (head.kind) {
    case 'mismatch':
      return (
        <HeadProblem title="최고 관리자 계정을 확인하지 못했어요" onReread={() => onReread('mismatch')}>
          발급 여부와 계정 목록이 서로 달라요. 다시 읽어서 확인해 주세요.
        </HeadProblem>
      )
    case 'issued':
      return (
        <FactGrid
          facts={[
            {
              name: '아이디',
              lines: [head.loginId],
              to: isSure && isPlatformReady(ACCOUNTS) ? `/platform/${ACCOUNTS}/${head.accountId}` : undefined,
            },
          ]}
        />
      )
    case 'none':
      return (
        <div className="flex flex-wrap items-center justify-between gap-gym-12">
          <p className="min-w-0 flex-[1_1_260px]">
            최고 관리자 계정을 만들어야 회원 앱에서 검색되고 등록 신청을 받을 수 있어요.
          </p>
          {isSure && isPlatformReady(`${ACCOUNTS}/new`) && (
            <ActionLink tone="primary" to={`/platform/${ACCOUNTS}/new?centerId=${centerId}`} className="max-sm:flex-[1_0_100%]">
              최고 관리자 계정 생성
            </ActionLink>
          )}
        </div>
      )
  }
}

function HeadProblem({ title, onReread, children }: { title: string; onReread: () => void; children: string }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-gym-12">
      <div className="min-w-0 flex-[1_1_260px]">
        <p className="font-bold">{title}</p>
        <p className="text-gym-label-14 text-gym-muted">{children}</p>
      </div>
      <ActionButton onClick={onReread}>다시 읽기</ActionButton>
    </div>
  )
}

type StateChangeProps = {
  center: PlatformCenter
  staleId?: string
  titleRef: RefObject<HTMLElement | null>
}

/** 센터의 정지나 복구 */
function StateChange({ center, staleId, titleRef }: StateChangeProps): ReactNode {
  const { action, running, isLost, noteId, blockedBy, ask, dialog } = useCenterState({ center, staleId })
  const words = WORDS[action]
  const suspends = action === 'suspend'
  const effect = suspends ? '정지하면 직원은 조회만 할 수 있어요.' : '복구하면 정지로 막혔던 일을 다시 할 수 있어요.'
  // 정지하던 중에 상태가 먼저 바뀌어 보이면 복구 버튼이 막힌 까닭을 글로 알린다.
  const otherRunning = running && running !== action
  return (
    <div className="flex items-center justify-between gap-gym-12 border-t border-gym-fill-pressed pt-gym-20 max-sm:mt-gym-12 lg:mt-auto">
      <p id={noteId} className="text-gym-label-14 text-gym-muted">
        {isLost ? `${words.unknown}. ${words.doNotRepeat}` : otherRunning ? `${WORDS[running].running}이에요.` : effect}
      </p>
      <ActionButton
        tone={suspends ? 'danger' : 'outline'}
        busy={running === action}
        blocked={blockedBy !== undefined}
        aria-describedby={blockedBy ?? noteId}
        onClick={ask}
        className="shrink-0"
      >
        {running === action ? words.running : words.run}
      </ActionButton>
      <CenterStateDialog dialog={dialog} titleRef={titleRef} />
    </div>
  )
}
