import type { ReactNode } from 'react'

/** 600px부터의 흰 판. 휴대폰에서는 안의 것이 스스로 흰 판이나 카드가 된다. */
export function Plate({ children }: { children: ReactNode }) {
  return <div className="sm:rounded-gym-20 sm:bg-gym-surface sm:px-gym-24 sm:pt-gym-20 sm:pb-gym-24 lg:max-xl:px-gym-20">{children}</div>
}
