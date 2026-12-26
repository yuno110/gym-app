import { ChevronDown, ChevronUp, Ellipsis, RotateCw } from 'lucide-react'
import { useId, useRef, useState, type Ref } from 'react'
import type { To } from 'react-router'
import type { Roster } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { useCommands } from '@/command/command-store'
import { useCancelBooking } from '@/features/bookings/use-cancel-booking'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { DetailBack } from '@/frame/DetailBack'
import { dateOf, dayLabel, timeOf } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { Chip } from '@/ui/Chip'
import { DetailTitle } from '@/ui/DetailTitle'
import { IconButton } from '@/ui/IconButton'
import { ManageMenuItem } from '@/ui/ManageLink'
import { MenuPanel } from '@/ui/MenuPanel'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { overOf } from './class-patch'
import { classTags, coachLabel, endLabel, peopleLabel, showsWaiting, type AdminClass } from './class-phase'
import { ClassInfo } from './ClassInfo'
import { ClassNewMenuItem } from './ClassNewLink'
import { useClassDetail } from './classes-queries'
import { whyNotClose } from './close-body'
import { CloseClassMenuItem, type CloseEntry } from './CloseClassButton'
import { CloseClassDialog, CloseUnsure } from './CloseClassDialog'
import { RosterList } from './RosterList'
import { isCancellingBooking, isSavingAttendance } from './use-attendance'
import { useUpdating } from './use-class-update'
import { useCloseClass } from './use-close-class'

const NOBODY = { confirmed: [] }

type Props = {
  classId: string
  /** 일정의 주소. 보던 날짜와 보기가 들어 있다. */
  back: To
  /** 주소에 있는 날짜와 보기. 거절돼 화면을 다시 열 때 이어 간다. */
  search: string
}

/** AW-22 수업 상세·명단. 보기, 출석, 대리 취소, 복사 개설, 폐강이 있고 수정으로 간다. */
export function ClassDetail({ classId, back, search }: Props) {
  const titleRef = useScreenTitle()
  const [infoId, staleId, savingId, cancellingId] = [useId(), useId(), useId(), useId()]
  const [closingId, updatingId] = [useId(), useId()]
  const [cancelUnsureId, closeUnsureId] = [useId(), useId()]
  const [infoOpen, setInfoOpen] = useState(false)
  const center = useCenterScope()!
  const withRoster = allows(center, 'roster_read')
  const canManage = allows(center, 'class_manage')
  const { info, roster, cls, asOf, isFetching, outOfStep, reload, reads } = useClassDetail(classId, withRoster, search)

  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  const people = roster.data
  const infoSettled = cls !== undefined || info.isFetchedAfterMount
  const rosterSettled = !withRoster || people !== undefined || roster.isFetchedAfterMount
  // 처음에는 둘을 다 읽은 뒤에 보인다. 둘 다 읽지 못했으면 보일 것이 없다.
  const hasContent = infoSettled && rosterSettled && (cls ?? people) !== undefined
  const loading = !hasContent && isFetching
  const isStale = !isFetching && ((cls && info.isError) || (people && roster.isError) || outOfStep)

  // 한 화면의 변경은 서로를 막는다. 출석은 줄마다 따로 저장하고, 대리 취소와 폐강은 창을 하나씩 둔다.
  const here = { path: `classes/${classId}${search}`, need: 'schedule_read' } as const
  const cancel = useCancelBooking({ ...here, notice: '예약을 취소하지 못해 권한을 다시 확인했어요' })
  const close = useCloseClass({
    classId,
    title: cls?.title,
    withRoster,
    info,
    returnTo: { ...here, notice: '수업을 폐강하지 못해 권한을 다시 확인했어요' },
  })
  const isUpdating = useUpdating(classId, info)
  const isSaving = useCommands((commands) => isSavingAttendance(commands, center.centerId, people ?? NOBODY))
  const isCancelling = useCommands((commands) => isCancellingBooking(commands, center.centerId, people ?? NOBODY))
  const unsureId = cancel.unsure ? cancelUnsureId : close.unsure ? closeUnsureId : undefined
  const suspendedId = canWrite(center) ? undefined : SUSPENDED_NOTE_ID
  const busyId = close.busy ? closingId : isUpdating ? updatingId : undefined
  const rowsBlockedBy = suspendedId ?? (reads.failed ? staleId : unsureId) ?? busyId
  const closing: CloseEntry | undefined = canManage
    ? {
        onPress: close.ask,
        busy: close.busy,
        why: whyNotClose(cls, asOf, close.lost),
        blockedBy:
          suspendedId ??
          (isStale ? staleId : unsureId) ??
          busyId ??
          (isSaving ? savingId : isCancelling ? cancellingId : undefined),
      }
    : undefined
  const editTo =
    canManage && cls && asOf && overOf(cls, asOf) === null
      ? { pathname: `/centers/${center.centerId}/classes/${classId}/edit`, search }
      : undefined
  const [sideRef, moreRef] = [useRef<HTMLButtonElement>(null), useRef<HTMLButtonElement>(null)]
  /** 폭에 따라 지금 보이는 폐강이나 더보기 버튼. 닫힌 뒤 초점을 받는다. */
  const opener = () => [sideRef.current, moreRef.current].find((it) => it && it.offsetParent !== null)

  return (
    <>
      <DetailBack to={back} label="수업 일정으로" hideTabs />
      <header className={cn('flex items-start justify-between gap-gym-12 max-sm:items-center max-sm:gap-gym-4', !hasContent && 'sr-only')}>
        <div className="flex min-w-0 flex-1 flex-col gap-gym-4 pt-gym-4 max-sm:gap-0 max-sm:pt-0">
          <div className="flex flex-wrap items-center gap-x-gym-12 gap-y-gym-4">
            {/* 읽는 동안에도 같은 제목을 두어 줄을 누른 초점을 바로 받는다. */}
            <DetailTitle ref={titleRef} className="text-gym-heading-17 text-balance">
              {hasContent && cls ? cls.title : '수업'}
            </DetailTitle>
            {hasContent && cls && asOf && (
              <span className="inline-flex gap-gym-4 max-sm:hidden">
                {classTags(cls, asOf).map(({ name, tone }) => (
                  <Chip key={name} tone={tone}>
                    {name}
                  </Chip>
                ))}
              </span>
            )}
          </div>
          {hasContent && <Summary cls={cls} roster={people} asOf={asOf} withRoster={withRoster} />}
        </div>
        {hasContent && (
          <div className="flex shrink-0 gap-gym-8 max-sm:gap-0">
            {cls && <InfoToggle open={infoOpen} controls={infoId} onToggle={() => setInfoOpen(!infoOpen)} />}
            <IconButton tone="surface" icon={RotateCw} label="수업 상세 다시 읽기" onClick={reload} />
            {closing && <MoreMenu ref={moreRef} copyId={cls?.classId} editTo={editTo} closing={closing} />}
          </div>
        )}
      </header>
      {!hasContent && (
        <div className="grid lg:flex-1">
          {loading ? (
            <StateBlock kind="loading" title="수업 정보를 불러오고 있어요" />
          ) : (
            <StateBlock kind="error" title="수업 정보를 불러오지 못했어요" onRetry={retry} />
          )}
        </div>
      )}
      {hasContent && !cls && (
        <Notice
          tone="warn"
          title="수업 정보를 불러오지 못했어요"
          action={
            <ActionButton busy={isFetching} onClick={retry}>
              {isFetching ? '확인하는 중' : '다시 시도'}
            </ActionButton>
          }
        >
          <p>명단은 계속 쓸 수 있어요.</p>
        </Notice>
      )}
      {isStale && <StateBlock kind="stale" id={staleId} onRetry={retry} />}
      <CloseUnsure id={closeUnsureId} close={close} />
      {isSaving && (canManage || allows(center, 'booking_manage', 'member_read')) && (
        <p id={savingId} className="sr-only">
          출석을 저장하는 동안에는 대리 취소와 폐강을 할 수 없어요.
        </p>
      )}
      {isCancelling && canManage && (
        <p id={cancellingId} className="sr-only">
          대리 취소를 하는 동안에는 폐강할 수 없어요.
        </p>
      )}
      {close.busy && (
        <p id={closingId} className="sr-only">
          폐강하는 동안에는 출석과 대리 취소를 할 수 없어요.
        </p>
      )}
      {isUpdating && (
        <p id={updatingId} className="sr-only">
          수업 수정을 저장하는 동안에는 출석, 대리 취소, 폐강을 할 수 없어요.
        </p>
      )}
      <CloseClassDialog
        dialog={close.dialog}
        finalFocus={() => (close.dialog.goesToTitle() ? null : opener()) ?? titleRef.current}
      />
      {hasContent && isFetching && (
        <p role="status" className="sr-only">
          수업 정보를 불러오고 있어요
        </p>
      )}
      {hasContent && (
        // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
        <div
          inert={isFetching}
          className={cn(
            'grid items-start gap-gym-12 sm:gap-gym-20 xl:grid-cols-[minmax(0,1fr)_var(--gym-side-width)]',
            isFetching && 'opacity-50',
          )}
        >
          {(cls || closing) && <ClassInfo id={infoId} cls={cls} open={infoOpen} closing={closing} editTo={editTo} closeRef={sideRef} />}
          {withRoster && (
            <div className="min-w-0 xl:col-start-1 xl:row-start-1">
              {people ? (
                <RosterList
                  roster={people}
                  cls={cls}
                  asOf={asOf}
                  reads={reads}
                  cancel={cancel}
                  unsureId={cancelUnsureId}
                  blockedBy={rowsBlockedBy}
                  savingId={isSaving ? savingId : undefined}
                  titleRef={titleRef}
                  search={search}
                  membersPath={allows(center, 'member_read') ? `/centers/${center.centerId}/members` : undefined}
                />
              ) : (
                <Panel title="확정 명단" rows aria-label="명단">
                  <StateBlock kind="error" title="잠시 문제가 생겼어요" onRetry={retry} />
                </Panel>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}

type SummaryProps = { cls?: AdminClass; roster?: Roster; asOf?: string; withRoster: boolean }

/** 제목 아래의 한 줄. 휴대폰에서는 시각, 인원, 상태만 보인다. */
function Summary({ cls, roster, asOf, withRoster }: SummaryProps) {
  const when = roster ?? cls
  if (!when) return null
  const confirmed = roster ? roster.confirmed.length : cls?.confirmedCount
  return (
    <p className="text-gym-muted max-sm:text-gym-label-14">
      <span className="whitespace-nowrap max-sm:hidden">{dayLabel(dateOf(when.startsAt))} </span>
      <span className="whitespace-nowrap">
        {timeOf(when.startsAt)}~{endLabel(when.startsAt, when.endsAt)}
      </span>
      {cls && (
        <span className="max-sm:hidden">
          {' · '}
          <span className="inline-block max-w-full">{cls.classTypeName}</span>
          {' · '}
          <span className="inline-block max-w-full">{coachLabel(cls.instructorName)}</span>
        </span>
      )}
      {cls && cls.cancelledAt === null && confirmed !== undefined && (
        // 명단을 볼 수 없으면 인원이 여기에만 있어 어느 폭에서나 대기와 함께 보인다.
        <span className={cn(withRoster && 'sm:hidden')}>
          {' · '}
          <strong className={cn('whitespace-nowrap', confirmed >= cls.capacity && 'text-gym-warn')}>
            {peopleLabel(confirmed, cls.capacity)}
          </strong>
          {!withRoster && showsWaiting(cls.waitingCount, cls.waitCapacity) && (
            <span className="whitespace-nowrap"> · 대기 {peopleLabel(cls.waitingCount, cls.waitCapacity)}</span>
          )}
        </span>
      )}
      {cls && asOf && (
        <span className="sm:hidden">
          {classTags(cls, asOf).map(({ name }) => (
            <span key={name} className="whitespace-nowrap">
              {' · '}
              {name}
            </span>
          ))}
        </span>
      )}
    </p>
  )
}

type MoreMenuProps = {
  ref: Ref<HTMLButtonElement>
  /** 복사해 개설할 수업. 수업 정보를 읽지 못했으면 비운다. */
  copyId?: string
  /** 수업 수정의 주소. 고칠 수 없는 수업이면 비운다. */
  editTo?: To
  closing: CloseEntry
}

/** 1280px보다 좁을 때 수업 관리의 버튼을 모아 둔다. 그보다 넓으면 수업 정보 아래에 있다. */
function MoreMenu({ ref, copyId, editTo, closing }: MoreMenuProps) {
  const [open, setOpen] = useState(false)
  /** 다른 화면이나 확인창으로 옮겨 가며 닫는 중. 초점은 그쪽이 받는다. */
  const leaving = useRef(false)
  function leave() {
    leaving.current = true
    setOpen(false)
  }
  return (
    <MenuPanel
      label="수업 더보기"
      align="end"
      open={open}
      onOpenChange={(next) => {
        leaving.current = false
        setOpen(next)
      }}
      finalFocus={() => !leaving.current}
      className="sm:w-60"
      trigger={<IconButton ref={ref} tone="surface" icon={Ellipsis} label="더보기" className="xl:hidden" />}
    >
      {editTo && (
        <ManageMenuItem to={editTo} onLeave={leave}>
          수정
        </ManageMenuItem>
      )}
      {copyId !== undefined && (
        <>
          <ClassNewMenuItem address={{ copy: copyId }} onLeave={leave}>
            이 수업으로 새로 개설
          </ClassNewMenuItem>
          <div className="mx-gym-12 my-gym-8 border-t border-gym-line" />
        </>
      )}
      <CloseClassMenuItem
        {...closing}
        onPress={() => {
          leave()
          closing.onPress()
        }}
      />
    </MenuPanel>
  )
}

/** 1280px보다 좁을 때 수업 정보를 펴고 접는다. 세로 태블릿에서만 이름이 보인다. */
function InfoToggle({ open, controls, onToggle }: { open: boolean; controls: string; onToggle: () => void }) {
  const Icon = open ? ChevronUp : ChevronDown
  return (
    <ActionButton
      tone="text"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={`수업 정보 ${open ? '접기' : '펼치기'}`}
      onClick={onToggle}
      className="px-gym-16 text-gym-text hover:text-gym-text active:bg-gym-fill-pressed aria-expanded:bg-transparent aria-expanded:text-gym-text max-sm:w-gym-touch-min max-sm:p-0 sm:border-gym-surface sm:bg-gym-surface sm:hover:bg-gym-surface sm:aria-expanded:bg-gym-surface lg:w-gym-touch-min lg:p-0 xl:hidden"
    >
      <span className="max-sm:hidden lg:hidden">수업 정보</span>
      <Icon aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20" />
    </ActionButton>
  )
}
