import { ChevronLeft } from 'lucide-react'
import { useContext } from 'react'
import { createPortal } from 'react-dom'
import type { To } from 'react-router'
import { ActionLink } from '@/ui/ActionLink'
import { BackSlot } from './back-slot'

type Props = {
  /** 돌아갈 목록의 주소. 목록이 주소에 둔 조건이 있으면 함께 넣는다. */
  to: To
  /** 읽어 주는 이름: 회원 목록으로 */
  label: string
  /** 휴대폰에서 하단 탭을 숨긴다. 수업 상세만 쓴다. */
  hideTabs?: boolean
}

/**
 * 상세의 뒤로 가기. 화면이 상세일 때 그리면 상단 바의 왼쪽에 들어간다.
 * 목록과 상세가 나란히 보이는 1024px부터는 보이지 않는다.
 */
export function DetailBack({ to, label, hideTabs }: Props) {
  const slot = useContext(BackSlot)
  if (!slot) return null
  return createPortal(
    <ActionLink
      to={to}
      tone="text"
      aria-label={label}
      data-back=""
      data-hide-tabs={hideTabs ? '' : undefined}
      className="w-gym-touch-min shrink-0 p-0 text-gym-text hover:text-gym-text active:bg-gym-fill-pressed lg:hidden"
    >
      <ChevronLeft aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20" />
    </ActionLink>,
    slot,
  )
}
