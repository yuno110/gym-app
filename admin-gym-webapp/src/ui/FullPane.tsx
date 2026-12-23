import type { ReactNode } from 'react'

/** 본문 전체를 한 열로 쓰는 화면의 자리. 폭마다 다른 여백이 들어 있고 PC에서는 이 안에서 스크롤한다. */
export function FullPane({ children }: { children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-gym-16 px-gym-16 pt-gym-12 pb-gym-20 sm:px-gym-20 sm:py-gym-24 lg:overflow-y-auto lg:p-gym-20 xl:p-gym-32">
      {children}
    </section>
  )
}
