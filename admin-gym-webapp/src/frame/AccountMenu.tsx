import { ChevronDown, UserRound } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { useCommands } from '@/command/command-store'
import { OtpReplaceDialog } from '@/features/account/OtpReplaceDialog'
import { PasswordDialog } from '@/features/account/PasswordDialog'
import { askToLeave, hasOtherInput, hasRunning, mustAsk, useLeaving } from '@/forms/leave-state'
import { useOneAtATime } from '@/lib/use-one-at-a-time'
import { cn } from '@/lib/utils'
import { logout } from '@/session/logout'
import { ActionButton } from '@/ui/ActionButton'
import { Bullet, BulletList } from '@/ui/BulletList'
import { PAGE_DIALOG_BUTTON } from '@/ui/dialog-look'
import { MENU_ITEM } from '@/ui/menu-item-look'
import { MenuPanel } from '@/ui/MenuPanel'
import { PageDialog } from '@/ui/PageDialog'

const NOTE = 'px-gym-12 py-gym-8 text-gym-small-13 text-gym-muted'

type Props = {
  /** 아직 확인하지 못했으면 없다. */
  loginId?: string
  isAppAdmin?: boolean
}

/** AW-04 계정 메뉴. 본인을 확인하기 전에는 비밀번호와 인증 앱을 바꿀 수 없다. */
export function AccountMenu({ loginId, isAppAdmin }: Props) {
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [forgot, setForgot] = useState(false)
  /** 내 비밀번호나 인증 앱을 바꾸는 창 */
  const [changing, setChanging] = useState<'password' | 'otp' | null>(null)
  const [asking, setAsking] = useState(false)
  /** 다른 화면으로 옮겨 가며 닫는 중. 초점은 새 화면의 제목이 받는다. */
  const leaving = useRef(false)
  const running = useCommands(hasRunning)
  const losesInput = useLeaving(hasOtherInput)
  const { busy, run } = useOneAtATime()
  // 기다리는 사이 처리가 끝나면 물음을 거두고 결과를 보인다.
  if (asking && !running && !busy) setAsking(false)

  function openChange(what: 'password' | 'otp') {
    setChanging(what)
    setOpen(false)
  }

  function leave() {
    if (running) {
      setOpen(false)
      setAsking(true)
      return
    }
    if (mustAsk()) setOpen(false)
    askToLeave(async () => {
      await run(logout)
      setOpen(false)
    })
  }

  return (
    <>
      <MenuPanel
        label="계정"
        align="end"
        open={open}
        onOpenChange={(next) => {
          leaving.current = false
          setOpen(next)
        }}
        // 창을 열려고 닫은 것이면 초점은 창이 받는다.
        finalFocus={() => !forgot && !asking && !changing && !leaving.current}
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
        {loginId && (
          <>
            <p className={NOTE}>{loginId}</p>
            <button type="button" className={MENU_ITEM} onClick={() => openChange('password')}>
              비밀번호 변경
            </button>
          </>
        )}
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
        {loginId && isAppAdmin && (
          <button type="button" className={MENU_ITEM} onClick={() => openChange('otp')}>
            OTP 다시 등록
          </button>
        )}
        {isAppAdmin && (
          <Link
            to="/account/records"
            className={MENU_ITEM}
            onClick={() => {
              leaving.current = true
              setOpen(false)
            }}
          >
            로그인 및 활동 기록
          </Link>
        )}
        <button type="button" className={MENU_ITEM} aria-disabled={busy || undefined} onClick={leave}>
          로그아웃
        </button>
        <p className={NOTE}>조작이 없으면 자동으로 로그아웃돼요.</p>
      </MenuPanel>
      {loginId && (
        <PasswordDialog
          open={changing === 'password'}
          onClose={() => setChanging(null)}
          loginId={loginId}
          finalFocus={button}
        />
      )}
      {loginId && isAppAdmin && (
        <OtpReplaceDialog
          open={changing === 'otp'}
          onClose={() => setChanging(null)}
          loginId={loginId}
          finalFocus={button}
        />
      )}
      <PageDialog
        title="비밀번호를 잊었을 때"
        open={forgot}
        onClose={() => setForgot(false)}
        finalFocus={button}
        footer={
          <ActionButton
            tone="neutral"
            onClick={() => setForgot(false)}
            className={PAGE_DIALOG_BUTTON}
          >
            닫기
          </ActionButton>
        }
      >
        <BulletList>
          <Bullet>코치는 센터 최고 관리자에게 초기화를 요청해 주세요.</Bullet>
          <Bullet>최고 관리자는 앱 관리자에게 초기화를 요청해 주세요.</Bullet>
          {isAppAdmin && <Bullet>앱 관리자는 서버에서 비밀번호를 초기화해야 해요.</Bullet>}
        </BulletList>
      </PageDialog>
      <PageDialog
        title="로그아웃할까요?"
        open={asking}
        onClose={() => setAsking(false)}
        busy={busy}
        finalFocus={button}
        footer={
          <>
            <ActionButton
              tone="neutral"
              blocked={busy}
              onClick={() => setAsking(false)}
              className={cn(PAGE_DIALOG_BUTTON, 'max-sm:hidden')}
            >
              닫기
            </ActionButton>
            <ActionButton tone="primary" busy={busy} onClick={() => run(logout)} className={PAGE_DIALOG_BUTTON}>
              로그아웃
            </ActionButton>
          </>
        }
      >
        <p>처리 중인 일이 있어요.</p>
        <BulletList>
          <Bullet>로그아웃하면 결과를 이 화면에서 바로 확인할 수 없어요.</Bullet>
          <Bullet>다시 로그인하면 확인할 수 있는 결과를 자동으로 확인해요.</Bullet>
          {losesInput && <Bullet>따로 입력하던 내용은 사라져요.</Bullet>}
        </BulletList>
      </PageDialog>
    </>
  )
}
