import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { canWrite, useCenterScope } from '@/access/scope'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { cn } from '@/lib/utils'
import type { ActionLook } from '@/ui/action-look'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { MENU_ITEM } from '@/ui/menu-item-look'
import { classNewSearch, type ClassNewAddress } from './class-new-address'

/** 정지 센터의 직원에게는 막힌 채로 보이고 상단의 안내를 이유로 가리킨다. */
const BLOCKED = { 'aria-disabled': true, 'aria-describedby': SUSPENDED_NOTE_ID } as const

function useClassNew(address: Partial<ClassNewAddress>) {
  const center = useCenterScope()!
  return {
    to: { pathname: `/centers/${center.centerId}/classes/new`, search: classNewSearch(address) },
    writable: canWrite(center),
  }
}

type Props = { address: Partial<ClassNewAddress>; children: ReactNode }

/** 수업 개설로 가는 버튼. 수업 관리 권한이 있을 때만 그린다. */
export function ClassNewLink({ address, children, ...look }: Props & ActionLook) {
  const { to, writable } = useClassNew(address)
  return writable ? (
    <ActionLink {...look} to={to}>
      {children}
    </ActionLink>
  ) : (
    <ActionButton {...look} blocked aria-describedby={BLOCKED['aria-describedby']}>
      {children}
    </ActionButton>
  )
}

/** 펼침 메뉴 안의 같은 버튼. onLeave는 다른 화면으로 가며 메뉴를 닫을 때다. */
export function ClassNewMenuItem({ address, children, onLeave }: Props & { onLeave: () => void }) {
  const { to, writable } = useClassNew(address)
  return writable ? (
    <Link to={to} className={MENU_ITEM} onClick={onLeave}>
      {children}
    </Link>
  ) : (
    <button type="button" {...BLOCKED} className={cn(MENU_ITEM, 'aria-disabled:bg-transparent aria-disabled:text-gym-disabled-text')}>
      {children}
    </button>
  )
}
