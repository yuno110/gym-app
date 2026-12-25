import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import type { CommandWords } from '@/command/command-words'
import type { CommandRun, CommandState } from '@/command/use-command'
import { trimEnds } from '@/lib/text'
import { cn } from '@/lib/utils'
import { ActionButton } from './ActionButton'
import { Bullet, BulletList } from './BulletList'
import { CommandNotice } from './CommandNotice'
import { DIALOG_BUTTON, PAGE_DIALOG_BUTTON } from './dialog-look'
import { FactGrid, type Fact } from './FactGrid'
import { Notice } from './Notice'
import { PageDialog } from './PageDialog'
import { ReasonField } from './ReasonField'
import { SmallDialog } from './SmallDialog'
import { StateBlock } from './StateBlock'

/** failed면 읽지 못한 것이고, retrying은 그 자리에서 다시 읽는 중이다. */
type Reading = { title: string; failed?: { title: string; retrying: boolean; onRetry: () => void } }

type Props = {
  title: string
  open: boolean
  onClose: () => void
  /** useCommand가 준 것 */
  command: Pick<CommandRun<never>, 'state' | 'reset'>
  /** 실행을 눌렀다. 여기서 command.run을 부른다. needsReason이면 다듬은 사유를 받는다. */
  onRun: (reason: string) => void
  words: CommandWords
  /** 무엇을 누구에게 하는지 */
  facts?: Fact[]
  /** 내용 아래의 한 줄 */
  note?: string
  /** 하면 생기는 일의 제목과 줄 */
  effects?: { title: string; lines: string[] }
  /** 막지 않고 미리 알릴 말. 실행 버튼의 설명으로도 읽힌다. */
  heads?: (string | { title: string; text: string })[]
  /** 알리기만 하고 고칠 것이 없으면 plain이다. */
  headTone?: ComponentProps<typeof Notice>['tone']
  /** 사유가 있어야 실행한다. 앱 관리자의 사유 칸이 나온다. */
  needsReason?: boolean
  /** 직원이 적는 사유 칸을 보인다. needsReason이 아니면 비워도 된다. */
  staffReason?: boolean
  /** 내용을 아직 읽지 못했다. 그동안 실행 버튼이 없다. */
  reading?: Reading
  /** 폼을 다시 받을 때마다 다른 값. DialogFrame의 stage를 본다. */
  stage?: string
  /** 내용과 생기는 일 사이에 둘 것 */
  children?: ReactNode
  /** 실행을 막는 까닭이 있는 곳의 id. 막지 않으면 비운다. */
  blockedBy?: string
  /** 되돌릴 수 없는 실행 */
  danger?: boolean
  /** 휴대폰에서도 가운데 작은 창으로 연다. 쓰는 곳은 구현계획 4.14절에 정해져 있다. */
  small?: boolean
  /** 닫기 버튼의 이름 */
  closeLabel?: string
  finalFocus?: ComponentProps<typeof SmallDialog>['finalFocus']
} & Pick<ComponentProps<typeof CommandNotice>, 'rejected' | 'howToCheck' | 'lastResort'>

/**
 * 변경의 확인창. 처리 중, 일시 장애, 거절, 결과 모름을 창 안에서 보인다. 처리 중에는 닫히지 않는다.
 * 끝나도 화면이 open을 내리거나 다른 화면으로 옮길 때까지 처리 중의 모습이다.
 * 일시 장애면 실행 버튼이 "다시 시도"가 되고, 거절되거나 결과를 모르면 "돌아가기"만 남는다.
 * rejected에 button을 주면 거절 안내 안에 버튼이 하나 더 있다.
 */
export function ConfirmDialog(props: Props) {
  const { title, open, onClose, command, onRun, words, needsReason, staffReason, reading, blockedBy, danger, small } = props
  const { closeLabel = '닫기', finalFocus } = props
  // 닫히는 동안에도 앞의 모습을 둔다. 바로 비우면 결과를 모르는 창에 실행 버튼이 스친다.
  const now = { state: command.state, rejected: props.rejected }
  const [last, setLast] = useState(now)
  if (open && (last.state !== now.state || last.rejected !== now.rejected)) setLast(now)
  const { state, rejected } = open ? now : last
  const { kind } = state
  const running = kind === 'running'
  const canRun = !reading && (kind === 'idle' || running || kind === 'busy')

  // 화면이 창을 닫으면 끝난 것을 비워, 다시 열 때 처음부터 시작한다.
  const { reset } = command
  useEffect(() => {
    if (open) return reset
  }, [open, reset])

  const [reason, setReason] = useState('')
  const [missing, setMissing] = useState(false)
  const headsId = useId()
  const reasonRef = useRef<HTMLTextAreaElement>(null)
  // 다시 열면 앞서 적던 사유는 없다.
  if (!open && (reason || missing)) {
    setReason('')
    setMissing(false)
  }

  function close() {
    command.reset()
    onClose()
  }

  function press() {
    const trimmed = trimEnds(reason)
    setMissing(needsReason === true && !trimmed)
    if (needsReason && !trimmed) reasonRef.current?.focus()
    else onRun(trimmed)
  }

  const Dialog = small ? SmallDialog : PageDialog
  const button = small ? DIALOG_BUTTON : PAGE_DIALOG_BUTTON
  return (
    <Dialog
      title={title}
      open={open}
      onClose={close}
      busy={running}
      staysOnOutsidePress
      finalFocus={finalFocus}
      stage={reading ? 'reading' : props.stage}
      footer={
        <>
          {(canRun || reading || !small) && (
            <ActionButton
              tone="neutral"
              blocked={running}
              onClick={close}
              // 화면 전체를 쓸 때는 위쪽에 닫기가 있다.
              className={cn(button, !small && 'max-sm:hidden')}
            >
              {closeLabel}
            </ActionButton>
          )}
          {canRun ? (
            <ActionButton
              tone={danger ? 'danger-fill' : 'primary'}
              busy={running}
              blocked={blockedBy !== undefined}
              onClick={press}
              aria-describedby={[props.heads && headsId, blockedBy].filter(Boolean).join(' ') || undefined}
              className={button}
            >
              {running ? words.running : kind === 'busy' ? '다시 시도' : words.run}
            </ActionButton>
          ) : (
            !reading && (
              <ActionButton tone="primary" onClick={close} className={button}>
                돌아가기
              </ActionButton>
            )
          )}
        </>
      }
    >
      {reading ? <ReadingBody {...reading} /> : <Body {...props} state={state} rejected={rejected} canRun={canRun} headsId={headsId} />}
      {(needsReason || staffReason) && canRun && (
        <ReasonField
          ref={reasonRef}
          value={reason}
          onChange={(value) => {
            setReason(value)
            setMissing(false)
          }}
          missing={missing}
          busy={running}
          required={needsReason === true}
          byStaff={staffReason}
        />
      )}
    </Dialog>
  )
}

function ReadingBody({ title, failed }: Reading) {
  if (!failed) return <StateBlock kind="loading" title={title} inPanel />
  return <StateBlock kind="error" title={failed.title} busy={failed.retrying} onRetry={failed.onRetry} inPanel />
}

type BodyProps = Pick<Props, 'children' | 'words' | 'facts' | 'note' | 'effects' | 'heads' | 'headTone' | 'rejected' | 'howToCheck' | 'lastResort'> & {
  state: CommandState
  canRun: boolean
  headsId: string
}

function Body({ children, state, words, facts, note, effects, heads, headTone = 'warn', rejected, howToCheck, lastResort, canRun, headsId }: BodyProps) {
  return (
    <>
      <CommandNotice state={state} words={words} rejected={rejected} howToCheck={howToCheck} lastResort={lastResort} />
      {heads && canRun && (
        <div id={headsId} className="contents">
          {heads.map((head) => {
            const { title, text } = typeof head === 'string' ? { title: head } : head
            return (
              <Notice key={title} tone={headTone} title={title}>
                {text && <p>{text}</p>}
              </Notice>
            )
          })}
        </div>
      )}
      {facts && <FactGrid facts={facts} />}
      {note && canRun && <p>{note}</p>}
      {canRun && children}
      {effects && canRun && (
        <section className="flex flex-col gap-gym-8">
          <h3 className="text-gym-label-14 font-bold">{effects.title}</h3>
          <BulletList>
            {effects.lines.map((line) => (
              <Bullet key={line}>{line}</Bullet>
            ))}
          </BulletList>
        </section>
      )}
    </>
  )
}
