import type { ComponentProps } from 'react'
import { useCenterScope } from '@/access/scope'
import { ManageLink, ManageMenuItem } from '@/ui/ManageLink'
import { classNewSearch, type ClassNewAddress } from './class-new-address'

type Address = { address: Partial<ClassNewAddress> }

function useClassNew(address: Partial<ClassNewAddress>) {
  const { centerId } = useCenterScope()!
  return { pathname: `/centers/${centerId}/classes/new`, search: classNewSearch(address) }
}

/** 수업 개설로 가는 버튼. 수업 관리 권한이 있을 때만 그린다. */
export function ClassNewLink({ address, ...props }: Address & Omit<ComponentProps<typeof ManageLink>, 'to'>) {
  return <ManageLink {...props} to={useClassNew(address)} />
}

/** 펼침 메뉴 안의 같은 버튼 */
export function ClassNewMenuItem({ address, ...props }: Address & Omit<ComponentProps<typeof ManageMenuItem>, 'to'>) {
  return <ManageMenuItem {...props} to={useClassNew(address)} />
}
