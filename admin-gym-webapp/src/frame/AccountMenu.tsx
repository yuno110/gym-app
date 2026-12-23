import { ChevronDown, UserRound } from 'lucide-react'
import { useRef, useState } from 'react'
import { useOneAtATime } from '@/lib/use-one-at-a-time'
import { logout } from '@/session/logout'
import { ActionButton } from '@/ui/ActionButton'
import { MENU_ITEM } from '@/ui/menu-item-look'
import { MenuPanel } from '@/ui/MenuPanel'
import { PageDialog } from '@/ui/PageDialog'

const NOTE = 'px-gym-12 py-gym-8 text-gym-small-13 text-gym-muted'

type Props = {
  /** 아직 확인하지 못했으면 없다. */
  loginId?: string
  isAppAdmin?: boolean
}

/** AW-04 계정 메뉴. 비밀번호 변경, OTP 다시 등록, 기록은 단계 7에서 더한다. */
export function AccountMenu({ loginId, isAppAdmin }: Props) {
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [forgot, setForgot] = useState(false)
  const { busy, run } = useOneAtATime()

  async function leave() {
    await run(logout)
    setOpen(false)
  }

  return (
    <>
      <MenuPanel
        label="계정"
        align="end"
        open={open}
        onOpenChange={setOpen}
        // 창을 열려고 닫은 것이면 초점은 창이 받는다.
        finalFocus={() => !forgot}
        className="sm:w-70"
        trigger={
          <ActionButton
            ref={button}
            tone="text"
            aria-label="계정"
            className="text-gym-text hover:text-gym-text aria-expanded:bg-transparent aria-expanded:text-gym-text max-sm:w-gym-touch-min max-sm:p-0"
          >
            <UserRound aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20 sm:-mt-gym-2" />
            <span className="max-sm:hidden">계정</span>
            <ChevronDown aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-16 max-sm:hidden sm:-mt-gym-2" />
          </ActionButton>
        }
      >
        {loginId && <p className={NOTE}>{loginId}</p>}
        <button
          type="button"
          className={MENU_ITEM}
          onClick={() => {
            setForgot(true)
            setOpen(false)
          }}
        >
          비밀번호를 잊었을 때
        </button>
        <button type="button" className={MENU_ITEM} aria-disabled={busy || undefined} onClick={leave}>
          로그아웃
        </button>
        <p className={NOTE}>조작이 없으면 자동으로 로그아웃돼요.</p>
      </MenuPanel>
      <PageDialog
        title="비밀번호를 잊었을 때"
        open={forgot}
        onClose={() => setForgot(false)}
        finalFocus={button}
        footer={
          <ActionButton
            tone="neutral"
            onClick={() => setForgot(false)}
            className="min-h-gym-field-height flex-1 sm:min-h-gym-touch-min sm:min-w-28 sm:flex-none"
          >
            닫기
          </ActionButton>
        }
      >
        <ul className="flex flex-col gap-gym-6">
          <HelpLine>코치는 센터 최고 관리자에게 초기화를 요청해 주세요.</HelpLine>
          <HelpLine>최고 관리자는 앱 관리자에게 초기화를 요청해 주세요.</HelpLine>
          {isAppAdmin && <HelpLine>앱 관리자는 서버에서 비밀번호를 초기화해야 해요.</HelpLine>}
        </ul>
      </PageDialog>
    </>
  )
}

function HelpLine({ children }: { children: string }) {
  return (
    <li className="relative pl-3.5 before:absolute before:top-2.25 before:left-gym-2 before:size-gym-4 before:rounded-gym-full before:bg-gym-muted">
      {children}
    </li>
  )
}
