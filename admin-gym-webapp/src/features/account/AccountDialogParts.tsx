import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { formatWait } from '@/lib/wait-time'
import { ActionButton } from '@/ui/ActionButton'
import { PAGE_DIALOG_BUTTON } from '@/ui/dialog-look'
import { Notice } from '@/ui/Notice'
import type { Problem } from './account-dialog'

const LOCK_ID = 'account-locked'

const NOTICES = {
  down: { title: '잠시 문제가 생겼어요', text: '잠시 뒤 다시 시도해 주세요.' },
  changed: {
    title: '그사이 비밀번호나 인증 앱이 바뀌었어요',
    text: '지금 비밀번호를 다시 입력해 주세요. 계속 안 되면 로그아웃한 뒤 다시 로그인해 주세요.',
  },
}

/** 폼 위의 안내. 잠김이 풀리면 저절로 사라진다. problem과 lockedFor는 useProblem이 준 것이다. */
export function ProblemNotice({ problem, lockedFor }: { problem: Problem | null; lockedFor: number }) {
  if (!problem) return null
  if (problem.kind === 'down' || problem.kind === 'changed') {
    const { title, text } = NOTICES[problem.kind]
    return (
      <Notice tone="warn" title={title}>
        <p>{text}</p>
      </Notice>
    )
  }
  if (problem.kind === 'locked' && lockedFor === 0) return null
  return (
    <Notice id={LOCK_ID} tone="warn" title="지금은 확인할 수 없어요">
      {problem.kind === 'locked' ? (
        // 처음 한 번만 읽히고 1초마다 다시 읽히지 않게 한다.
        <p role="timer" aria-live="off">
          {formatWait(lockedFor)} 뒤에 다시 시도해 주세요.
        </p>
      ) : (
        <p>잠시 뒤 다시 시도해 주세요.</p>
      )}
    </Notice>
  )
}

type FooterProps = {
  busy: boolean
  onClose: () => void
  /** 실행 버튼. 없으면 닫기만 있고 휴대폰에서도 보인다. */
  run?: ReactNode
}

/** 창의 아래쪽 버튼. 실행이 있으면 휴대폰에서는 위쪽의 닫기를 쓴다. */
export function Footer({ busy, onClose, run }: FooterProps) {
  return (
    <>
      <ActionButton
        tone="neutral"
        blocked={busy}
        onClick={onClose}
        className={cn(PAGE_DIALOG_BUTTON, run && 'max-sm:hidden')}
      >
        닫기
      </ActionButton>
      {run}
    </>
  )
}

/** 실행 버튼. locked면 잠긴 까닭을 설명으로 잇는다. */
export function RunButton({ locked, ...props }: Omit<ComponentProps<typeof ActionButton>, 'tone' | 'className'> & { locked?: boolean }) {
  return (
    <ActionButton
      {...props}
      tone="primary"
      blocked={locked}
      aria-describedby={locked ? LOCK_ID : undefined}
      className={PAGE_DIALOG_BUTTON}
    />
  )
}

/** 비밀번호 관리자가 채우고 바꿀 계정. 보이지 않는다. */
export function AccountHint({ loginId }: { loginId: string }) {
  return <input type="text" name="username" autoComplete="username" value={loginId} readOnly hidden />
}
