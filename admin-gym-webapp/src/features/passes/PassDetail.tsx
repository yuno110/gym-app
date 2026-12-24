import { CircleAlert, RotateCw } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { useCenterScope } from '@/access/scope'
import { useClassTypes } from '@/api/shared-queries'
import type { CommandState } from '@/command/use-command'
import { STATUS_CHIP } from '@/features/members/member-status'
import { passMark } from '@/lib/pass-status'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { CommandNotice } from '@/ui/CommandNotice'
import { FactGrid } from '@/ui/FactGrid'
import { IconButton } from '@/ui/IconButton'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { HoldForm } from './HoldForm'
import { HoldList } from './HoldList'
import { howToCheckHold } from './hold-form'
import { HoldPassDialog } from './HoldPassDialog'
import { PassBookings, PassHistory } from './PassHistory'
import { passDetailFacts } from './pass-facts'
import { RevokePassDialog } from './RevokePassDialog'
import { HOLD, useHoldPass } from './use-hold-pass'
import { REVOKE, useRevokePass, type RevokePass } from './use-revoke-pass'

type Props = {
  centerMemberId: string
  passId: string
  member: CenterMember | undefined
  /** 처음 읽거나 다시 읽는 중 */
  isFetching: boolean
  /** 마지막으로 읽은 것이 실패했다. */
  failed: boolean
  reload: () => void
  /** 회원 상세의 주소 */
  memberPath: string
}

const TABS = [
  { id: 'holds', name: '홀딩' },
  { id: 'history', name: '사용 이력' },
  { id: 'bookings', name: '예약' },
] as const
type Tab = (typeof TABS)[number]['id']

const REFUSED: CommandState = { kind: 'rejected', code: 'STATE_CHANGED' }

/** AW-31 수강권 상세. 회원에게서 이 passId 하나만 찾고, 없으면 비슷한 것을 찾지 않는다. passId를 key로 준다. */
export function PassDetail({ centerMemberId, passId, member, isFetching, failed, reload, memberPath }: Props) {
  const center = useCenterScope()!
  // 제목은 읽는 동안에도 있다. 수강권을 고르면 바로 초점을 받고, 이름이 온 뒤에 초점을 다시 옮기지 않는다.
  const titleRef = useScreenTitle()
  const [tab, setTab] = useState<Tab>('holds')
  const [staleId, runningId] = [useId(), useId()]
  const types = useClassTypes()
  const pass = member?.passes?.find((it) => it.passId === passId)
  const target = member && pass && { member, pass }
  const shared = { centerMemberId, passId, target, isReading: isFetching, staleId: failed ? staleId : undefined }
  const revoke = useRevokePass(shared)
  const { lostId, unsure } = revoke
  // 회수와 홀딩은 하나가 처리 중이거나, 거절된 뒤 정지됐는지 모르는 동안 다른 하나도 누르지 못한다.
  const hold = useHoldPass({
    ...shared,
    other: revoke.button.busy ? { id: runningId } : unsure && { id: unsure.id, text: unsure.notice.title },
  })
  const revokeButton = {
    ...revoke.button,
    blockedBy: revoke.button.blockedBy ?? (hold.busy ? runningId : hold.unsure?.id),
  }

  function reloadAll() {
    reload()
    if (types.isError) void types.refetch({ cancelRefetch: false })
  }
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reloadAll()
  }

  const mark = target && passMark(target.pass, target.member.today)
  // 이미 회수된 것은 다시 회수할 수 없다.
  const canRevoke = pass?.revokedAt === null && allows(center, 'pass_manage')
  return (
    <>
      <header className={target ? 'flex items-start justify-between gap-gym-12' : 'sr-only'}>
        <div className={cn('flex min-w-0 flex-1 flex-col gap-gym-4 pt-gym-4', isFetching && 'opacity-50')}>
          <div className="flex flex-wrap items-center gap-x-gym-12 gap-y-gym-4">
            <h2
              ref={titleRef}
              tabIndex={-1}
              className="min-w-0 text-gym-heading-20 font-extrabold text-balance sm:text-gym-title-26"
            >
              {pass?.name ?? '수강권 상세'}
            </h2>
            {mark && <Chip tone={mark === '회수됨' ? 'warn' : 'plain'}>{mark}</Chip>}
          </div>
          {/* PC에서는 옆의 목록 위에 있다. */}
          {target && (
            <p className="flex flex-wrap items-center gap-x-gym-8 gap-y-gym-4 lg:hidden">
              <strong className="min-w-0 font-bold">{target.member.name}</strong>
              <Chip tone={STATUS_CHIP[target.member.status].tone}>{STATUS_CHIP[target.member.status].label}</Chip>
            </p>
          )}
        </div>
        {target && (
          <div className="flex shrink-0 gap-gym-8">
            <IconButton tone="surface" icon={RotateCw} label="수강권 다시 읽기" onClick={reloadAll} />
            {canRevoke && (
              <div inert={isFetching} className={cn('ml-gym-16 max-lg:hidden', isFetching && 'opacity-50')}>
                <RevokeButton button={revokeButton} />
              </div>
            )}
          </div>
        )}
      </header>
      {(revoke.button.busy || hold.busy) && (
        <p id={runningId} hidden>
          {revoke.button.busy ? REVOKE.running : HOLD.running}
        </p>
      )}
      {!target && (
        <div className="lg:grid lg:flex-1">
          {isFetching ? (
            <StateBlock kind="loading" title="수강권을 불러오고 있어요" />
          ) : failed ? (
            <StateBlock kind="error" title="수강권을 불러오지 못했어요" onRetry={retry} />
          ) : (
            <StateBlock
              kind="empty"
              icon={CircleAlert}
              title="이 수강권을 찾을 수 없어요"
              lines={['회원 상세에서 수강권을 다시 확인해 주세요.']}
              action={<ActionLink to={memberPath}>회원 상세로</ActionLink>}
            />
          )}
        </div>
      )}
      {target && failed && <StateBlock kind="stale" id={staleId} onRetry={retry} />}
      {target && lostId && (
        <Notice id={lostId} tone="warn" title={`${REVOKE.unknown}. ${REVOKE.doNotRepeat}`}>
          <p>다시 읽어 회수됨으로 바뀌었는지 확인해 주세요.</p>
        </Notice>
      )}
      {target && unsure && (
        <CommandNotice id={unsure.id} state={REFUSED} words={REVOKE} rejected={unsure.notice} howToCheck="" />
      )}
      {target && hold.lost && (
        <Notice id={hold.lost.id} tone="warn" title={`${HOLD.unknown}. ${HOLD.doNotRepeat}`}>
          <p>{hold.lost.period}</p>
          <p>{howToCheckHold(allows(center, 'history_read'))}</p>
        </Notice>
      )}
      {target && hold.unsure && (
        <CommandNotice id={hold.unsure.id} state={REFUSED} words={HOLD} rejected={hold.unsure.notice} howToCheck="" />
      )}
      {target && isFetching && (
        <p role="status" className="sr-only">
          수강권을 불러오고 있어요
        </p>
      )}
      {target && (
        // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
        <div inert={isFetching} className={cn('flex flex-col gap-gym-12 sm:gap-gym-20', isFetching && 'opacity-50')}>
          <Panel title="기본 정보" aria-label="기본 정보">
            <FactGrid facts={passDetailFacts(target.pass, types.data)} />
          </Panel>
          <TabSwitch tab={tab} onChange={(next) => (next === 'holds' ? setTab(next) : hold.leaveTo(() => setTab(next)))} />
          <TabPanel on={tab === 'holds'}>
            <HoldList pass={target.pass} hold={hold} form={hold.isOpen && <HoldForm target={target} hold={hold} />} />
          </TabPanel>
          <TabPanel on={tab === 'history'}>
            <PassHistory pass={target.pass} />
          </TabPanel>
          <TabPanel on={tab === 'bookings'}>
            <PassBookings passId={passId} bookings={target.member.bookings} />
          </TabPanel>
          {canRevoke && (
            // 휴대폰과 태블릿에서는 잘못 누르지 않게 맨 아래에 떨어뜨려 둔다.
            <div className="flex items-center justify-between gap-gym-12 border-t border-gym-fill-pressed pt-gym-20 max-sm:mt-gym-12 lg:hidden">
              <p className="text-gym-label-14 text-gym-muted">회수하면 되돌릴 수 없어요.</p>
              <RevokeButton button={revokeButton} />
            </div>
          )}
        </div>
      )}
      <RevokePassDialog dialog={revoke.dialog} titleRef={titleRef} />
      <HoldPassDialog dialog={hold.dialog} titleRef={titleRef} />
    </>
  )
}

function RevokeButton({ button: { busy, blockedBy, onPress } }: { button: RevokePass['button'] }) {
  return (
    <ActionButton
      tone="danger"
      busy={busy}
      blocked={blockedBy !== undefined}
      aria-describedby={blockedBy}
      onClick={onPress}
      className="shrink-0"
    >
      {busy ? REVOKE.running : '수강권 회수'}
    </ActionButton>
  )
}

/** 1024px부터 홀딩, 사용 이력, 예약을 바꿔 본다. 그보다 좁으면 셋이 이어져 있어 없다. */
function TabSwitch({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <div role="group" aria-label="보는 내용" className="inline-flex self-start rounded-gym-full bg-gym-fill max-lg:hidden">
      {TABS.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === tab}
          onClick={() => onChange(id)}
          // 보이는 알약은 36px이고, 누르는 영역은 투명한 테두리까지 44px이다.
          className="min-h-gym-touch-min rounded-gym-full border-4 border-transparent bg-clip-padding px-gym-16 pt-gym-2 font-medium not-first:-ml-gym-8 aria-pressed:bg-gym-surface aria-pressed:font-bold"
        >
          {name}
        </button>
      ))}
    </div>
  )
}

const TabPanel = ({ on, children }: { on: boolean; children: ReactNode }) => (
  <div className={cn(!on && 'lg:hidden')}>{children}</div>
)
