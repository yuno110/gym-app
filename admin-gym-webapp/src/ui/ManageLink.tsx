import type { ReactNode } from 'react'
import { Link, type To } from 'react-router'
import { canWrite, useCenterScope } from '@/access/scope'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { cn } from '@/lib/utils'
import type { ActionLook } from './action-look'
import { ActionButton } from './ActionButton'
import { ActionLink } from './ActionLink'
import { MENU_ITEM } from './menu-item-look'

type Props = { to: To; children: ReactNode }

/** 센터 자료를 만들거나 고치는 화면으로 가는 버튼. 정지 센터의 직원에게는 막힌 채로 보이고 상단의 안내를 이유로 가리킨다. */
export function ManageLink({ to, children, ...look }: Props & ActionLook & { /** 줄마다 있는 버튼의 이름 */ 'aria-label'?: string }) {
  return canWrite(useCenterScope()!) ? (
    <ActionLink {...look} to={to}>
      {children}
    </ActionLink>
  ) : (
    <ActionButton {...look} blocked aria-describedby={SUSPENDED_NOTE_ID}>
      {children}
    </ActionButton>
  )
}

/** 펼침 메뉴 안의 같은 버튼. onLeave는 다른 화면으로 가며 메뉴를 닫을 때다. */
export function ManageMenuItem({ to, children, onLeave }: Props & { onLeave: () => void }) {
  return canWrite(useCenterScope()!) ? (
    <Link to={to} className={MENU_ITEM} onClick={onLeave}>
      {children}
    </Link>
  ) : (
    <button
      type="button"
      aria-disabled
      aria-describedby={SUSPENDED_NOTE_ID}
      className={cn(MENU_ITEM, 'aria-disabled:bg-transparent aria-disabled:text-gym-disabled-text')}
    >
      {children}
    </button>
  )
}
