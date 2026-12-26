import { CloudOff, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { ActionButton } from './ActionButton'
import { Notice } from './Notice'
import { ScreenTitle } from './ScreenTitle'
import { Spinner } from './Spinner'
import { useScreenTitle } from './use-screen-title'

type Retry = {
  onRetry: () => void
  /** 다시 하는 중에도 이 자리를 그대로 둘 때 */
  busy?: boolean
}

type Place = {
  /** 이미 흰 판 안에 둘 때. 휴대폰에서도 바탕을 그리지 않는다. */
  inPanel?: boolean
}

type Props =
  /** 처음 읽는 중 */
  | ({ kind: 'loading'; title: string } & Place)
  /** 빈 결과나 안내. 아직 없는 것과 조건에 없는 것은 title로 구별한다. */
  | ({ kind: 'empty' } & BlankProps)
  /** 읽지 못했다. 빈 결과로 바꾸지 않는다. */
  | ({ kind: 'error'; title: string; lines?: string[]; /** 다시 시도 아래의 다른 길 */ more?: ReactNode } & Retry & Place)
  /** 다시 읽지 못했다. 앞서 읽은 내용 위에 두고 내용은 지우지 않는다. */
  | ({ kind: 'stale'; /** 막힌 버튼이 이유로 가리킬 때 준다. */ id?: string } & Retry)

/**
 * 조회 결과의 자리. 읽는 중, 빈 결과, 오류, 다시 읽기 실패를 그린다.
 * 휴대폰에서는 스스로 흰 판이 되고, 600px부터는 바탕이 없다.
 *
 *   <StateBlock kind="error" title="회원을 불러오지 못했어요" onRetry={refetch} />
 */
export function StateBlock(props: Props) {
  switch (props.kind) {
    case 'loading':
      return (
        <div role="status" className={cn(BLANK, !props.inPanel && PHONE_PANEL)}>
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
          action={
            <>
              <RetryButton {...props} />
              {props.more}
            </>
          }
          inPanel={props.inPanel}
          alert
        />
      )
    case 'stale':
      return (
        <Notice id={props.id} tone="warn" title="새로 읽지 못했어요" action={<RetryButton {...props} />}>
          <p>아래 내용은 최신이 아닐 수 있어요.</p>
        </Notice>
      )
  }
}

const BLANK = 'flex flex-col items-center justify-center gap-gym-8 px-gym-20 py-10 text-center sm:py-12'
const PANEL = 'rounded-gym-16 bg-gym-surface p-gym-16 sm:rounded-gym-20 sm:px-gym-20 sm:py-12'
const PHONE_PANEL = 'max-sm:rounded-gym-16 max-sm:bg-gym-surface'
const LINE = 'text-gym-label-14 text-balance text-gym-muted'

function RetryButton({ onRetry, busy }: Retry) {
  return (
    <ActionButton busy={busy} onClick={onRetry}>
      {busy ? '확인하는 중' : '다시 시도'}
    </ActionButton>
  )
}

type BlankProps = Place & {
  icon: LucideIcon
  title: string
  lines?: string[]
  action?: ReactNode
  /** 어느 폭에서나 스스로 흰 판이 된다. */
  panel?: boolean
  /** 화면에 이것 하나만 있어 title이 화면 제목(h1)일 때. 화면이 바뀌면 초점을 받는다. */
  heading?: boolean
}

function Blank({ icon: Icon, title, lines = [], action, panel, inPanel, heading, alert }: BlankProps & { alert?: boolean }) {
  return (
    <div
      role={alert ? 'alert' : undefined}
      className={cn(BLANK, panel ? PANEL : !inPanel && PHONE_PANEL)}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} className="size-gym-32 text-gym-muted" />
      {heading ? <Heading>{title}</Heading> : <p className={TITLE}>{title}</p>}
      {lines.map((line) => (
        <p key={line} className={LINE}>
          {line}
        </p>
      ))}
      {action && <div className="mt-gym-8 flex flex-col items-center gap-gym-8">{action}</div>}
    </div>
  )
}

const TITLE = 'text-gym-body-16 font-bold text-balance'

function Heading({ children }: { children: string }) {
  const titleRef = useScreenTitle()
  return (
    <ScreenTitle ref={titleRef} className={TITLE}>
      {children}
    </ScreenTitle>
  )
}
