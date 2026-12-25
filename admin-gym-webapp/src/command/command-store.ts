import { create } from 'zustand'
import { useCenterSelection } from '@/access/center-selection'
import { centerScope } from '@/access/scope'
import { rereadQueries } from '@/lib/query'
import { currentCredential, useSession } from '@/session/session'
import { queueToast } from '@/ui/show-toast'
import { commandKey, isFromOutside, type CommandSubject } from './command-target'
import { lateDone } from './command-words'
import { askResult, runCommand, type Command, type Outcome, type RunResult } from './run-command'

/** 처리 중이거나 결과를 모르는 변경 한 건 */
type Entry = {
  requestId: string
  key: string
  command: Command<unknown>
  /** 누른 계정. 다른 계정이 로그인하면 버린다. */
  accountId: string
  sessionNo: number
  /** 누른 때의 세션과 센터가 이어지는지 */
  inScope: () => boolean
  phase: 'running' | 'unknown'
  /** 보내거나 묻는 중 */
  active: boolean
  /** 결과를 물었지만 답을 받지 못했다. */
  unanswered: boolean
  /** 보내거나 묻는 중에 네트워크가 돌아왔다. 답을 받지 못하면 한 번 더 묻는다. */
  cameOnline: boolean
  /** 누른 화면에 결과를 알린다. 화면을 떠나거나 세션이 바뀌면 없앤다. */
  notify?: (outcome: Outcome<unknown>) => void
}

/**
 * 처리 중이거나 결과를 모르는 변경. 화면을 떠나거나 로그아웃해도 남고 새로고침하면 사라진다.
 * 입력과 R이 들어 있으므로 메모리에만 둔다. 바꾸는 것은 이 파일의 함수만 한다.
 */
export const useCommands = create<{
  entries: readonly Entry[]
  /** 끝났지만 누른 화면이 아직 넘어가지 않은 것. 처리는 끝났으므로 나갈 때 묻지 않고, 누르는 것만 막는다. */
  finished: readonly { requestId: string; key: string }[]
}>()(() => ({ entries: [], finished: [] }))

const { getState, setState } = useCommands
const patch = (requestId: string, change: Partial<Entry>) =>
  setState(({ entries }) => ({
    entries: entries.map((entry) => (entry.requestId === requestId ? { ...entry, ...change } : entry)),
  }))
const isSession = (sessionNo: number) => () => useSession.getState().sessionNo === sessionNo

/**
 * 변경을 시작한다. 화면은 useCommand로 부른다.
 * 같은 대상의 같은 동작이 처리 중이거나 결과를 모르면 보내지 않고 false를 준다.
 */
export function startCommand<R>(
  command: Command<R>,
  requestId: string,
  notify: (outcome: Outcome<R>) => void,
): boolean {
  const { sessionNo, view } = useSession.getState()
  const accountId = currentCredential()?.accountId
  const key = commandKey(command)
  if (view.phase !== 'ready' || !accountId || blockOf(getState(), key)) return false

  const entry: Entry = {
    requestId,
    key,
    command: command as Command<unknown>,
    accountId,
    sessionNo,
    inScope: sameScope(command),
    phase: 'running',
    active: true,
    unanswered: false,
    cameOnline: false,
    notify: notify as Entry['notify'],
  }
  setState(({ entries }) => ({ entries: [...entries, entry] }))
  void runCommand(command, requestId, isSession(sessionNo)).then((result) => settle(requestId, result))
  return true
}

/** 이 대상의 같은 동작을 막을지. 끝났지만 화면이 넘어가는 중이면 처리 중과 같다. */
export function blockOf({ entries, finished }: ReturnType<typeof getState>, key: string): 'running' | 'unknown' | null {
  const entry = entries.find((it) => it.key === key)
  return entry?.phase ?? (finished.some((it) => it.key === key) ? 'running' : null)
}

/** 끝난 뒤 화면이 넘어가거나 창이 닫힐 때까지 막아 둔다. releaseCommand로 푼다. */
export const finishCommand = (command: Command<unknown>, requestId: string) =>
  setState(({ finished }) => ({ finished: [...finished, { requestId, key: commandKey(command) }] }))

export const releaseCommand = (requestId: string) =>
  setState(({ finished }) => ({ finished: finished.filter((it) => it.requestId !== requestId) }))

/**
 * 결과를 모르던 건을 버려 같은 대상에 다시 보낼 수 있게 한다. 대상을 다시 읽어, 앞에 보낸 것이 이미 끝났고 이제는 처리될 수
 * 없다는 것을 아는 화면만 부른다. 예: 버전을 함께 보내는 변경에서 버전이 그보다 올랐을 때
 * 보낸 입력을 봐야 알면 isPast로 가른다.
 */
export function dropUnknown(subject: CommandSubject, isPast: (input: object) => boolean = () => true) {
  const key = commandKey(subject)
  setState(({ entries }) => ({
    entries: entries.filter((it) => it.key !== key || it.phase !== 'unknown' || !isPast(it.command.input)),
  }))
}

/** 누른 화면을 떠났다. 처리와 결과 확인은 이어지고 화면에 알리지만 않는다. */
export const leaveCommand = (requestId: string) => patch(requestId, { notify: undefined })

/** 지금의 세션과 센터가 이어지는지 나중에 묻는 함수. 센터 밖에서 하는 변경은 세션만 본다. */
export function sameScope(subject: CommandSubject) {
  const { sessionNo } = useSession.getState()
  const { scopeNo } = useCenterSelection.getState()
  return () =>
    useSession.getState().sessionNo === sessionNo &&
    (isFromOutside(subject) || useCenterSelection.getState().scopeNo === scopeNo)
}

/**
 * 누른 계정이 그 센터를 보고 있는지. 센터를 나갔다 돌아왔거나 다시 로그인한 것도 같다.
 * sameScope가 이어지면 권한을 다시 확인하는 중이어도 같다.
 */
const isHere = ({ accountId, inScope, command }: Entry) => () => {
  if (inScope()) return true
  if (currentCredential()?.accountId !== accountId) return false
  if (isFromOutside(command)) return true
  return centerScope(useSession.getState().view, useCenterSelection.getState().center)?.centerId === command.centerId
}

function settle(requestId: string, result: RunResult<unknown>) {
  const entry = getState().entries.find((it) => it.requestId === requestId)
  // 기다리는 사이 다른 계정이 로그인해 버린 건이다.
  if (!entry) return
  if (result.kind === 'held' && entry.command.confirm === 'x8') {
    patch(requestId, { active: false })
    // 이미 다시 로그인했을 수 있다.
    checkHeld()
    return
  }

  const { command, key, inScope, notify } = entry
  if (result.kind === 'unknown' && result.unanswered && entry.cameOnline) {
    check(entry, entry.sessionNo, 0)
    return
  }
  if (result.kind === 'unknown' && command.confirm === 'x8') {
    patch(requestId, { phase: 'unknown', active: false, unanswered: result.unanswered ?? false })
  } else {
    // 화면에 알리기 전에 지운다. 화면이 바로 다른 곳으로 옮길 때 처리 중이라고 묻지 않는다.
    setState(({ entries }) => ({ entries: entries.filter((it) => it !== entry) }))
  }
  // 누른 화면은 떠났지만 같은 대상을 막고 있던 화면을 보고 있으면, 막힘이 풀리는 까닭을 알린다.
  const stillWanted = isHere(entry)
  const tellWatcher = (toast: { title: string; text: string }) => {
    if (watched.has(key) && stillWanted()) queueToast({ ...toast, stillWanted })
  }
  const { name, unsure } = command.label
  // 나갔다 돌아온 센터나 다시 로그인한 화면에는 맡겨 둔 것도 없다.
  if (unsure && (result.kind === 'unknown' || result.kind === 'held') && !inScope()) tellWatcher({ title: unsure, text: name })
  // 서버에 묻지 않는 변경(공지)은 세션이 바뀌면 더 할 일이 없다.
  if (result.kind === 'dropped' || result.kind === 'held') return
  if (result.kind === 'done') command.forget?.()
  if (result.kind === 'unknown' && command.confirm === 'reread') command.lost?.()
  // 끝난 변경은 모두 처리 이력에 남으므로 변경마다 적지 않는다.
  if (result.kind === 'done' || result.kind === 'unknown') rereadQueries(command.centerId, [...command.rereads, 'activities'])
  if (notify) {
    // 센터를 바꿨다면 새 센터의 화면에 알리지 않는다.
    if (inScope()) notify(result)
    return
  }
  if (result.kind === 'done') tellWatcher(lateDone(command.label))
}

/** 지금 화면이 막힘을 보이고 있는 대상과 그것을 보는 버튼의 수 */
const watched = new Map<string, number>()

/** 화면이 이 대상의 막힘을 보인다. 돌려주는 함수를 부르면 그만 본다. */
export function watchTarget(key: string) {
  const add = (count: number) => {
    const now = (watched.get(key) ?? 0) + count
    if (now > 0) watched.set(key, now)
    else watched.delete(key)
  }
  add(1)
  return () => add(-1)
}

function check({ requestId, command }: Entry, sessionNo: number, again?: number) {
  patch(requestId, { active: true, sessionNo, cameOnline: false })
  void askResult(command, requestId, isSession(sessionNo), again).then((result) => settle(requestId, result))
}

/** 앞 세션에서 남은 건을 다시 로그인한 뒤 한 번 확인한다. */
function checkHeld() {
  const { sessionNo, view } = useSession.getState()
  if (view.phase !== 'ready') return
  for (const entry of getState().entries) {
    if (!entry.active && entry.sessionNo !== sessionNo) check(entry, sessionNo)
  }
}

useSession.subscribe(({ sessionNo }, before) => {
  if (sessionNo !== before.sessionNo) {
    const accountId = currentCredential()?.accountId
    setState(({ entries }) => ({
      entries: entries
        .filter((entry) => !accountId || entry.accountId === accountId)
        .map((entry) => ({ ...entry, notify: undefined })),
    }))
  }
  checkHeld()
})

// 네트워크가 끊겨 묻지 못한 건은 돌아왔을 때 한 번 더 묻는다. 묻는 중이면 그 답을 받지 못했을 때 묻는다.
addEventListener('online', () => {
  const { sessionNo } = useSession.getState()
  for (const entry of getState().entries) {
    if (entry.active) patch(entry.requestId, { cameOnline: true })
    else if (entry.unanswered && entry.sessionNo === sessionNo) check(entry, sessionNo, 0)
  }
})
