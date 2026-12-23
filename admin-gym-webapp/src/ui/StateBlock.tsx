import { CloudOff, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { ActionButton } from './ActionButton'
import { Notice } from './Notice'
import { Spinner } from './Spinner'
import { useScreenTitle } from './use-screen-title'

type Retry = {
  onRetry: () => void
  /** 다시 하는 중에도 이 자리를 그대로 둘 때 */
  busy?: boolean
}


type Props =
  /** 처음 읽는 중 */
  | { kind: 'loading'; title: string }
  /** 빈 결과나 안내. 아직 없는 것과 조건에 없는 것은 title로 구별한다. */
  | ({ kind: 'empty' } & BlankProps)
  /** 읽지 못했다. 빈 결과로 바꾸지 않는다. */
  | ({ kind: 'error'; title: string; lines?: string[] } & Retry)
  /** 다시 읽지 못했다. 앞서 읽은 내용 위에 두고 내용은 지우지 않는다. */
  | ({ kind: 'stale' } & Retry)

/**
 * 조회 결과의 자리. 읽는 중, 빈 결과, 오류, 다시 읽기 실패를 그린다.
 *
 *   <StateBlock kind="error" title="회원을 불러오지 못했어요" onRetry={refetch} />
 */
export function StateBlock(props: Props) {
  switch (props.kind) {
    case 'loading':
      return (
        <div role="status" className={BLANK}>
          <Spinner className="size-7 text-gym-accent" />
          <p className={LINE}>{props.title}</p>
        </div>
      )
    case 'empty':
      return <Blank {...props} />
    case 'error':
      return (
        <Blank
          icon={CloudOff}
          title={props.title}
          lines={props.lines ?? ['잠시 뒤 다시 시도해 주세요.']}
          action={<RetryButton {...props} />}
          alert
        />
      )
    case 'stale':
      return (
        <Notice tone="warn" title="새로 읽지 못했어요" action={<RetryButton {...props} />}>
          <p>아래 내용은 최신이 아닐 수 있어요.</p>
        </Notice>
      )
  }
}

const BLANK = 'flex flex-col items-center justify-center gap-gym-8 px-gym-20 py-10 text-center sm:py-12'
const LINE = 'text-gym-label-14 text-balance text-gym-muted'

function RetryButton({ onRetry, busy }: Retry) {
  return (
    <ActionButton busy={busy} onClick={onRetry}>
      {busy ? '확인하는 중' : '다시 시도'}
    </ActionButton>
  )
}

type BlankProps = {
  icon: LucideIcon
  title: string
  lines?: string[]
  action?: ReactNode
  /** 흰 판 위에 그린다. */
  panel?: boolean
  /** 화면에 이것 하나만 있어 title이 화면 제목(h1)일 때. 화면이 바뀌면 초점을 받는다. */
  heading?: boolean
}

function Blank({ icon: Icon, title, lines = [], action, panel, heading, alert }: BlankProps & { alert?: boolean }) {
  return (
    <div
      role={alert ? 'alert' : undefined}
      className={cn(BLANK, panel && 'rounded-gym-16 bg-gym-surface p-gym-16 sm:rounded-gym-20 sm:px-gym-20 sm:py-12')}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} className="size-gym-32 text-gym-muted" />
      {heading ? <ScreenTitle>{title}</ScreenTitle> : <p className={TITLE}>{title}</p>}
      {lines.map((line) => (
        <p key={line} className={LINE}>
          {line}
        </p>
      ))}
      {action && <div className="mt-gym-8 flex">{action}</div>}
    </div>
  )
}

const TITLE = 'text-gym-body-16 font-bold text-balance'

function ScreenTitle({ children }: { children: string }) {
  const titleRef = useScreenTitle()
  return (
    <h1 ref={titleRef} tabIndex={-1} className={TITLE}>
      {children}
    </h1>
  )
}
