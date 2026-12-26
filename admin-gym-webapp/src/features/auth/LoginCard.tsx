import type { ReactNode } from 'react'
import { ScreenTitle } from '@/ui/ScreenTitle'
import { useScreenTitle } from '@/ui/use-screen-title'

type Props = {
  title: string
  /** 문서 제목에 쓸 단계의 이름. 없으면 title이다. */
  name?: string
  lead: string
  children: ReactNode
  /** 흰 판 아래의 안내 */
  help?: ReactNode
  /** 제목 대신 입력 칸에 초점을 두는 단계는 false */
  focusTitle?: boolean
}

/** 로그인 단계가 함께 쓰는 가운데 한 덩어리 */
export function LoginCard({ title, name, lead, children, help, focusTitle }: Props) {
  const titleRef = useScreenTitle(focusTitle)
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-110 flex-col gap-gym-24 px-gym-16 pt-10 pb-gym-32 sm:justify-center sm:px-0 sm:py-gym-32">
      <section className="flex flex-col gap-gym-24 rounded-gym-20 bg-gym-surface p-gym-20 sm:p-gym-32">
        <div className="flex flex-col gap-gym-4">
          <ScreenTitle ref={titleRef} name={name} className="text-balance sm:text-gym-title-26">
            {title}
          </ScreenTitle>
          <p className="text-gym-muted">{lead}</p>
        </div>
        {children}
      </section>
      {help && <section className="flex flex-col gap-gym-20 px-gym-20 sm:px-gym-32">{help}</section>}
    </main>
  )
}

export function HelpText({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="text-gym-label-14">
      <h2 className="font-bold">{title}</h2>
      {lines.map((line) => (
        <p key={line} className="mt-gym-4 text-gym-muted">
          {line}
        </p>
      ))}
    </div>
  )
}

/** 앱 관리자의 QR과 번호 단계에 보이는 안내 */
export function LostPhoneHelp() {
  return (
    <HelpText
      title="휴대폰을 쓸 수 없을 때"
      lines={['로그인할 수 없으면 서버에서 인증 앱 등록을 초기화해야 해요.']}
    />
  )
}
