import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { Roster } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { useCenterScope } from '@/access/scope'
import { suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommands } from '@/command/command-store'
import { useCommandBlock, type CommandState } from '@/command/use-command'
import { queryClient, readAtOf, rereadQueries } from '@/lib/query'
import type { NoticeText } from '@/ui/CommandNotice'
import { isReserved, overOf } from './class-patch'
import type { useEditedClass } from './classes-queries'
import { isCancellingBooking, isSavingAttendance } from './use-attendance'

export const SAVE = commandWords('저장')

/** 일시 장애와, 다시 읽어도 까닭이 보이지 않는 409 */
export const TRY_LATER: NoticeText = { title: '잠시 문제가 생겼어요', text: `${SAVE.notDone} 잠시 뒤 다시 시도해 주세요.` }

/** 정지 때문이 아닌 409의 까닭. 폐강, 종료, 예약 생김의 차례로 가른다. other는 다시 읽어도 까닭이 보이지 않는 것이다. */
type ChangedWhy = 'closed' | 'ended' | 'reserved' | 'other'

const CHANGED: Record<ChangedWhy, NoticeText> = {
  closed: { title: '그사이 수업이 폐강됐어요', text: SAVE.notDone },
  ended: { title: '그사이 수업이 끝났어요', text: SAVE.notDone },
  reserved: {
    title: '그사이 예약이나 대기가 생겼어요',
    text: `${SAVE.notDone} 제목, 설명, 강사는 입력한 그대로 있어요. 확인하고 다시 저장해 주세요.`,
  },
  other: TRY_LATER,
}

type Read = {
  /** 이 거절 때문에 읽는다. */
  about: CommandState
  result: 'reading' | 'failed' | ChangedWhy
  /** "다시 확인"을 눌러 다시 읽는 중 */
  again: boolean
}

/**
 * 수정이 409 STATE_CHANGED로 거절된 까닭을 확인한다. 정지를 확인하면서 수업도 새로 읽는다. 둘을 다 알기 전에는 까닭을 말하지 않고
 * 저장도 막는다. 창을 닫아도 확인은 이어진다. wasReserved는 보낸 때 이미 예약이나 대기가 있었는지다.
 */
export function useChangedCheck(state: CommandState, reread: ReturnType<typeof useEditedClass>['reread'], wasReserved: boolean) {
  const { centerId } = useCenterScope()!
  const check = useSuspendedCheck(state)
  const [read, setRead] = useState<Read | null>(null)
  if (state.kind === 'rejected' && errorHandling(state.code) === 'reread' && read?.about !== state) {
    setRead({ about: state, result: 'reading', again: false })
  }
  const reading = read?.result === 'reading' ? read : null
  const start = useEffectEvent(
    (about: Read) =>
      void reread().then((now) => {
        const cls = now?.classes[0]
        // 폐강, 종료, 예약은 일정의 줄에도 나온다.
        if (cls) rereadQueries(centerId, ['classes', 'classRoster'])
        const why = cls && (overOf(cls, now.asOf) ?? (!wasReserved && isReserved(cls) ? 'reserved' : 'other'))
        setRead((it) => (it === about ? { ...it, result: why ?? 'failed', again: false } : it))
      }),
  )
  useEffect(() => {
    if (reading) start(reading)
  }, [reading])

  const isUnread = reading !== null || read?.result === 'failed'
  const retry = () => setRead((it) => (it?.result === 'failed' ? { ...it, result: 'reading', again: true } : it))
  const why = read && read.result !== 'reading' && read.result !== 'failed' ? read.result : 'other'
  const changed = read && isUnread ? unread(read, retry) : CHANGED[why]
  return {
    /** 저장하지 않은 까닭. 창을 닫은 뒤에도 아직 모르는 동안에는 남는다. */
    notice: suspendedNotice(check, SAVE, changed) ?? (isUnread ? changed : undefined),
    /** 까닭을 아직 모른다. */
    blocks: check.blocks || isUnread,
  }
}

function unread({ result, again }: Read, onPress: () => void): NoticeText {
  const button = { label: '다시 확인', onPress, busy: again }
  if (result === 'failed') {
    return { title: '수업 정보를 불러오지 못했어요', text: `${SAVE.notDone} 수업이 바뀌었는지 다시 확인해 주세요.`, button }
  }
  return { title: '수업 정보를 불러오고 있어요', text: SAVE.notDone, button: again ? button : undefined }
}

/** 이 수업의 다른 변경이 처리 중이라 저장을 막는 까닭 */
export const BUSY_WITH = {
  close: '폐강하는 동안에는 수업을 수정할 수 없어요.',
  cancel: '대리 취소를 하는 동안에는 수업을 수정할 수 없어요.',
  attendance: '출석을 저장하는 동안에는 수업을 수정할 수 없어요.',
}

/**
 * 수업 상세에서 보내고 온 폐강, 대리 취소, 출석이 처리 중인지. 이 화면은 명단을 읽지 않으므로 상세가 읽어 둔 명단으로
 * 이 수업의 예약인지 안다. 끝나면 수업을 새로 읽고, 다 읽을 때까지는 화면이 isFetching으로 막는다.
 */
export function useOtherChange(classId: string, reload: () => void): keyof typeof BUSY_WITH | null {
  const { centerId } = useCenterScope()!
  const closing = useCommandBlock({ operation: 'cancel_class', centerId, input: { classId } }) === 'running'
  const booking = useCommands((commands) => {
    const people = { confirmed: rostersOf(centerId, classId).flatMap(({ confirmed }) => confirmed) }
    if (isCancellingBooking(commands, centerId, people)) return 'cancel'
    return isSavingAttendance(commands, centerId, people) ? 'attendance' : null
  })
  const other = closing ? 'close' : booking
  const before = useRef(other)
  const onDone = useEffectEvent(reload)
  useLayoutEffect(() => {
    if (other === null && before.current !== null) onDone()
    before.current = other
  }, [other])
  return other
}

const rostersOf = (centerId: string, classId: string) =>
  queryClient
    .getQueryCache()
    .findAll({
      predicate: ({ queryKey: [area, , , itsCenterId, name, id] }) =>
        area === 'center' && itsCenterId === centerId && name === 'classRoster' && id === classId,
    })
    .flatMap(({ state }) => (state.data ? [state.data as Roster] : []))

type Info = {
  dataUpdatedAt: number
  isError: boolean
  isFetching: boolean
  refetch: (options: { cancelRefetch: boolean }) => unknown
}

/**
 * 수업 상세가 보는 수정의 막힘. 저장하는 중에 나가 상세로 왔으면 끝날 때까지, 끝나면 새 수업 정보를 읽을 때까지 true다.
 * 그동안 출석, 대리 취소, 폐강을 막는다.
 */
export function useUpdating(classId: string, info: Info): boolean {
  const { centerId } = useCenterScope()!
  const running = useCommandBlock({ operation: 'update_class', centerId, input: { classId } }) === 'running'
  const [since, setSince] = useState<number | null>(null)
  const wasRunning = useRef(false)
  const onDone = useEffectEvent(() => {
    // 저장됐으면 이미 새로 읽고 있다. 그 답을 함께 기다린다.
    void info.refetch({ cancelRefetch: false })
    setSince(readAtOf(centerId, 'class', classId))
  })
  useLayoutEffect(() => {
    if (wasRunning.current && !running) onDone()
    wasRunning.current = running
  }, [running])
  return running || (since !== null && info.dataUpdatedAt <= since && !(info.isError && !info.isFetching))
}
