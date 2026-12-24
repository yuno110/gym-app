import { useCallback, useEffect, useRef, useState } from 'react'
import type { Path } from 'react-router'
import { useCenterSelection } from '@/access/center-selection'
import { allows } from '@/access/permissions'
import { centerScope } from '@/access/scope'
import { useSession } from '@/session/session'
import { useLeaveGuard } from './use-leave-guard'

// 수업 개설에서 적던 값을 수업 종류를 만들고 돌아올 때까지 맡아 둔다. 두 업무가 함께 써서 여기에 둔다.
// 메모리에만 둔다. 주소에도 브라우저 저장소에도 남기지 않으며, 새로고침하면 사라진다.

/** 개설 화면이 처음 열릴 때 주소에 있던 것. 이것이 모두 같아야 같은 개설이다. 만든 종류의 type은 보지 않는다. */
type Opened = Record<'date' | 'copy' | 'template', string | null>

/** 어느 개설 화면인지 주소에서 읽는다. 종류 화면도 같은 이름으로 들고 있다가 돌려준다. */
export function classNewOpened(params: URLSearchParams): Opened {
  const read = (name: keyof Opened) => params.get(name) || null
  return { date: read('date'), copy: read('copy'), template: read('template') }
}

type Draft = {
  /** 어느 개설 화면의 것인지. 주소가 다르면 채우지 않는다. */
  opened: string
  /** 개설 화면이 자기 모양으로 맡기고 찾는다. */
  input?: unknown
  /** 사용자가 적은 것이 있는지. 있으면 돌아오지 않고 다른 곳으로 갈 때 묻는다. */
  dirty?: boolean
  /** 방금 만든 종류. 목록을 읽지 못해도 이름을 보인다. */
  madeType?: { id: string; name: string }
}

let kept: (Draft & { owner: string }) | null = null

/** 맡긴 뒤 세션이나 센터가 바뀌었거나 개설할 권한을 잃었으면 다른 값이다. */
function currentOwner() {
  const { sessionNo, view } = useSession.getState()
  const { scopeNo, center } = useCenterSelection.getState()
  const scope = centerScope(view, center)
  return { owner: `${sessionNo}/${scopeNo}`, lost: view.phase === 'ready' && !(scope && allows(scope, 'class_manage')) }
}

function dropOthers() {
  const { owner, lost } = currentOwner()
  if (kept && (lost || kept.owner !== owner)) kept = null
}
useSession.subscribe(dropOthers)
useCenterSelection.subscribe(dropOthers)

const nameOf = ({ date, copy, template }: Opened) => JSON.stringify([date, copy, template])

/** 적던 값을 맡긴다. 화면을 옮기기 바로 전에 부른다. */
export function keepClassInput(opened: Opened, input: unknown, dirty: boolean) {
  kept = { owner: currentOwner().owner, opened: nameOf(opened), input, dirty }
}

/** 만든 종류를 맡아 둔 값과 함께 둔다. */
export function keepMadeType(opened: Opened, madeType: { id: string; name: string }) {
  kept = { ...readClassDraft(opened), owner: currentOwner().owner, opened: nameOf(opened), madeType }
}

/** 이 개설 화면이 맡긴 것. 화면이 열린 뒤 dropClassDraft로 비운다. */
export function readClassDraft(opened: Opened): Draft | null {
  dropOthers()
  return kept?.opened === nameOf(opened) ? kept : null
}

export function dropClassDraft() {
  kept = null
}

/**
 * 수업 종류 화면이 쓴다. 맡아 둔 값이 있는데 그 값을 채울 개설로 돌아가지 않으면 묻고, 떠나면 비운다.
 * 날짜나 복사할 수업이 다른 개설은 값을 채우지 않으므로 다른 곳이다. opened는 개설에서 온 것이 아니면 null이고,
 * classNew는 개설 화면의 pathname이다.
 */
export function useClassDraftGuard(opened: Opened | null, classNew: string) {
  const [dirty] = useState(() => opened !== null && readClassDraft(opened)?.dirty === true)
  const name = opened && nameOf(opened)
  const fills = useCallback(
    ({ pathname, search }: Path) => pathname === classNew && nameOf(classNewOpened(new URLSearchParams(search))) === name,
    [classNew, name],
  )
  useLeaveGuard(dirty, false, fills)
  const shown = useRef(false)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
      // 개설 화면은 그리면서 이미 읽었다. StrictMode가 껐다 켠 것이면 비우지 않는다.
      queueMicrotask(() => {
        if (!shown.current) dropClassDraft()
      })
    }
  }, [])
}
