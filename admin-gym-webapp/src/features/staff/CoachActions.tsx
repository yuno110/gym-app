import { useId, type ReactNode, type RefObject } from 'react'
import type { Coach } from '../../../../contracts/generated/admin/types.gen.js'
import { noticeLine } from '@/access/suspended-notice'
import type { CommandState } from '@/command/use-command'
import { FormBar } from '@/forms/FormBar'
import { FormBody } from '@/forms/FormLayout'
import { askToLeave } from '@/forms/leave-state'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import type { Fact } from '@/ui/FactGrid'
import { Notice } from '@/ui/Notice'
import { SectionTitle } from '@/ui/SectionTitle'
import { PASSWORD_NEXT, type ShownPassword } from '@/ui/use-issued-password'
import { permissionChanges, WORDS, type CoachAction } from './coach-body'
import { permissionLines } from './coach-form'
import { PermissionPicker } from './PermissionPicker'
import { useCoachActions, type AskedCoach, type CoachActions as Actions } from './use-coach-actions'
import type { CoachDraft } from './use-coach-draft'

const REFUSED: CommandState = { kind: 'rejected', code: 'STATE_CHANGED' }

type Dialog = {
  title: string
  effects: { title: string; lines: string[] }
  howToCheck: string
  danger?: boolean
}
/** 창을 닫은 뒤 화면에 남는 안내의 끝. 처리되지 않은 것을 눈으로 확인해도 막혀 있어 다시 하는 길을 알린다. */
const RETRY = '바뀌지 않았으면 브라우저를 새로고침한 뒤 다시 해 주세요.'
/** 해제한 업무가 있을 때만 저장하면 생기는 일에 더한다. */
const REMOVED = '해제한 업무는 메뉴와 화면에서 보이지 않아요.'
const STATUS_CHECK = '코치 정보를 다시 읽어서 상태를 확인해 주세요.'
const DIALOGS: Record<CoachAction, Dialog> = {
  save: {
    title: '코치 권한을 저장할까요?',
    effects: {
      title: '저장하면',
      lines: ['로그아웃하지 않고 코치의 다음 조작부터 적용돼요.'],
    },
    howToCheck: '코치 정보를 다시 읽어서 권한이 바뀌었는지 확인해 주세요.',
  },
  reset: {
    title: '비밀번호를 초기화할까요?',
    effects: {
      title: '초기화하면',
      lines: [
        '지금 비밀번호와 전에 만든 임시 비밀번호는 바로 못 쓰게 돼요.',
        '로그인한 모든 기기에서 로그아웃돼요.',
        PASSWORD_NEXT,
      ],
    },
    howToCheck: '코치가 지금 비밀번호로 로그인되는지 확인해 주세요.',
    danger: true,
  },
  deactivate: {
    title: '코치 계정을 비활성화할까요?',
    effects: {
      title: '비활성화하면',
      lines: [
        '바로 로그아웃되고 로그인할 수 없어요.',
        '이 코치가 처리한 기록은 그대로 남아요.',
        '다시 쓰려면 권한을 확인하고 재활성화해야 해요.',
      ],
    },
    howToCheck: STATUS_CHECK,
    danger: true,
  },
  reactivate: {
    title: '코치 계정을 재활성화할까요?',
    effects: {
      title: '재활성화하면',
      lines: [
        '예전 비밀번호로는 로그인할 수 없어요.',
        PASSWORD_NEXT,
        '코치는 로그인할 때 새 비밀번호를 정해야 해요.',
      ],
    },
    howToCheck: STATUS_CHECK,
  },
}

type Props = {
  coach: Coach
  draft: CoachDraft
  /** 코치를 다시 읽는 중 */
  isReading: boolean
  /** 새로 읽지 못했다는 안내의 id. 새로 읽은 값이면 비운다. */
  staleId?: string
  /** 적던 것을 두고 다시 읽는다. */
  onReread: () => void
  showPassword: ShownPassword['show']
  /** 여는 버튼이 사라지거나 막혔을 때 초점을 받을 상세의 제목 */
  titleRef: RefObject<HTMLElement | null>
}

/** AW-53의 권한 고르기와 저장, 비밀번호 초기화, 비활성화, 재활성화. 코치마다 새로 만들어지는 상세에서 쓴다. */
export function CoachActions({ coach, draft, isReading, staleId, onReread, showPassword, titleRef }: Props) {
  const actions = useCoachActions({ coach, draft, isReading, staleId, showPassword })
  const { writable, running, unsure, submit, isLost, blockedBy, ask, dialog } = actions
  const { active } = coach
  const { dirty } = draft
  const [noteId, passwordId, dangerId] = [useId(), useId(), useId()]
  useLeaveGuard(dirty, running === submit)

  const words = WORDS[submit]
  const lost = isLost(submit)
  const lostTitle = `${words.unknown}. ${words.doNotRepeat}`
  const submitBlock = blockedBy(submit, actions.lostId)
  const submitting = running === submit
  /** 실행 줄에 보일 까닭. 위쪽 안내는 버튼까지 내려오면 보이지 않는다. 정지 센터의 안내는 늘 보인다. */
  function note(): string | undefined {
    if (!writable || submitting) return undefined
    if (lost) return lostTitle
    if (unsure) return noticeLine(unsure.notice)
    if (staleId && !dialog.open) return '새로 읽지 못했어요.'
    // 창이 열려도 남긴다. 줄의 높이가 바뀌면 뒤의 화면이 밀린다.
    if (dirty) return undefined
    return active ? '바꾼 권한이 없어요.' : '바꾼 권한이 없어요. 그대로 재활성화할 수 있어요.'
  }
  const text = note()
  const unchanged = active && !dirty
  /** 재활성화의 결과를 모른 채 활성인 것을 알았다. 그 임시 비밀번호는 보인 적이 없다. */
  const maybeOn = active && actions.isOver('reactivate')

  return (
    <>
      {running && (
        <p id={actions.runningId} hidden>
          {WORDS[running].running}
        </p>
      )}
      {!active && (
        <Notice tone="surface" title="비활성 계정이라 로그인할 수 없어요">
          <p>맡길 업무를 다시 확인하고 재활성화해 주세요. 임시 비밀번호를 새로 만들어요.</p>
        </Notice>
      )}
      {lost && (
        <Notice id={actions.lostId} tone="warn" title={lostTitle} action={<ActionButton onClick={onReread}>다시 읽기</ActionButton>}>
          <p>
            다시 읽어서 {active ? '권한이 바뀌었는지' : '활성으로 바뀌었는지'} 확인해 주세요. {RETRY}
          </p>
        </Notice>
      )}
      {maybeOn && (
        <Notice tone="warn" title="앞서 보낸 재활성화가 됐을 수 있어요">
          <p>임시 비밀번호는 보여 드리지 못했어요. 코치가 로그인하지 못하면 비밀번호를 초기화해서 전달해 주세요.</p>
        </Notice>
      )}
      {unsure && (
        <CommandNotice id={unsure.id} state={REFUSED} words={dialog.words} rejected={unsure.notice} howToCheck="" />
      )}
      {draft.reverted && !dialog.open && (
        <Notice tone="warn" title="그사이 코치 계정이 바뀌어 고른 업무를 되돌렸어요">
          <p>지금 맡은 업무를 확인하고 다시 골라 주세요.</p>
        </Notice>
      )}
      {/* 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다. */}
      <div
        inert={isReading}
        className={cn('flex flex-col gap-gym-12 max-sm:flex-1 sm:gap-gym-20', isReading && 'opacity-50')}
      >
        <FormBody
          aria-label="코치 권한"
          busy={running !== undefined}
          onSubmit={(event) => {
            event.preventDefault()
            ask(submit)
          }}
        >
          <PermissionPicker
            key={draft.round}
            value={draft.picked}
            saved={draft.saved}
            onChange={draft.pick}
            off={!writable || running !== undefined}
            offBy={writable ? undefined : SUSPENDED_NOTE_ID}
          />
          <FormBar note={text === undefined ? undefined : { id: noteId, text }}>
            <ActionButton
              tone="neutral"
              blocked={!writable || !dirty || running !== undefined}
              aria-describedby={writable ? undefined : SUSPENDED_NOTE_ID}
              onClick={draft.drop}
            >
              되돌리기
            </ActionButton>
            <ActionButton
              type="submit"
              tone="primary"
              busy={submitting}
              blocked={submitBlock !== undefined || unchanged}
              aria-describedby={submitBlock ?? (text === undefined ? undefined : noteId)}
            >
              {submitting ? words.running : active ? '권한 저장' : words.run}
            </ActionButton>
          </FormBar>
        </FormBody>
        {active && (
          <>
            <PasswordReset id={passwordId} actions={actions} />
            <div className="flex items-center justify-between gap-gym-12 border-t border-gym-fill-pressed pt-gym-20 max-sm:mt-gym-12">
              <p id={dangerId} className="text-gym-label-14 text-gym-muted">
                {isLost('deactivate')
                  ? `비활성화됐는지 확인하지 못했어요. 다시 비활성화하지 마세요. 다시 읽어서 상태를 확인해 주세요. ${RETRY}`
                  : '비활성화하면 바로 로그아웃되고 로그인할 수 없어요.'}
              </p>
              <OpenButton
                actions={actions}
                action="deactivate"
                noteId={dangerId}
                // 비활성화하면 고르던 업무도 사라진다.
                onClick={() =>
                  askToLeave(() => {
                    draft.drop()
                    ask('deactivate')
                  }, 'deactivate')
                }
              >
                계정 비활성화
              </OpenButton>
            </div>
          </>
        )}
      </div>
      <CoachActionDialog dialog={dialog} titleRef={titleRef} />
    </>
  )
}

/** 코치가 비밀번호를 잊었을 때. 고르던 업무와 관계없어 묻지 않고, 초기화한 뒤에도 고른 것이 남는다. */
function PasswordReset({ id, actions }: { id: string; actions: Actions }) {
  return (
    <section
      aria-label="비밀번호"
      className="flex flex-wrap items-center justify-between gap-x-gym-24 gap-y-gym-12 rounded-gym-20 bg-gym-surface p-gym-16 max-sm:mt-gym-24 sm:px-gym-24 sm:py-gym-20 lg:max-xl:px-gym-20"
    >
      <div className="min-w-0 flex-[1_1_260px]">
        <SectionTitle className="text-gym-heading-17 font-extrabold">비밀번호</SectionTitle>
        <p id={id} className="text-gym-label-14 text-gym-muted">
          {actions.isLost('reset')
            ? '초기화됐는지 확인하지 못했어요. 다시 초기화하지 마세요. 코치가 지금 비밀번호로 로그인되는지 먼저 확인해 주세요. 로그인되는데도 초기화해야 하면 브라우저를 새로고침한 뒤 다시 해 주세요.'
            : actions.isOver('reset')
              ? '앞서 보낸 초기화가 됐을 수 있어요. 코치가 지금 비밀번호로 로그인하지 못할 때만 다시 초기화해 주세요.'
              : '코치가 비밀번호를 잊었을 때 임시 비밀번호를 새로 만들어요.'}
        </p>
      </div>
      <OpenButton actions={actions} action="reset" noteId={id} onClick={() => actions.ask('reset')}>
        비밀번호 초기화
      </OpenButton>
    </section>
  )
}

type OpenButtonProps = {
  actions: Actions
  action: CoachAction
  /** 옆의 글. 막혔을 때도 까닭이 여기에 있다. */
  noteId: string
  onClick: () => void
  children: ReactNode
}

function OpenButton({ actions, action, noteId, onClick, children }: OpenButtonProps) {
  const busy = actions.running === action
  const blockedBy = actions.blockedBy(action, noteId)
  return (
    <ActionButton
      tone={action === 'deactivate' ? 'danger' : 'outline'}
      busy={busy}
      blocked={blockedBy !== undefined}
      aria-describedby={blockedBy ?? noteId}
      onClick={onClick}
      className={cn('shrink-0', action === 'reset' && 'max-sm:flex-[1_0_100%]')}
    >
      {busy ? WORDS[action].running : children}
    </ActionButton>
  )
}

function factsOf({ action, coach, picked }: AskedCoach): Fact[] {
  const { added, removed } = permissionChanges(coach.permissions, picked)
  const changes = [
    ...(added.length > 0 ? [{ name: '추가', lines: added }] : []),
    ...(removed.length > 0 ? [{ name: '해제', lines: removed }] : []),
  ]
  const who = { name: '코치', lines: [coach.loginId] }
  if (action === 'save') return [who, ...changes]
  if (action === 'reactivate') return [who, { name: '맡길 업무', lines: permissionLines(picked) }, ...changes]
  return [who]
}

function effectsOf({ action, coach, picked }: AskedCoach): Dialog['effects'] {
  const { effects } = DIALOGS[action]
  const removes = action === 'save' && permissionChanges(coach.permissions, picked).removed.length > 0
  return removes ? { ...effects, lines: [...effects.lines, REMOVED] } : effects
}

function CoachActionDialog({ dialog, titleRef }: { dialog: Actions['dialog'] } & Pick<Props, 'titleRef'>) {
  const { open, asked, words, command, rejected, asksReason, reasonRefused, close, send, goesToTitle } = dialog
  if (!asked) return null
  const { title, howToCheck, danger } = DIALOGS[asked.action]
  return (
    <ConfirmDialog
      title={title}
      open={open}
      onClose={close}
      command={command}
      onRun={send}
      words={words}
      stage={reasonRefused ? 'again' : 'form'}
      heads={reasonRefused ? [{ title: '사유를 다시 적어 주세요', text: words.notDone }] : undefined}
      facts={factsOf(asked)}
      effects={effectsOf(asked)}
      needsReason={asksReason}
      rejected={rejected}
      howToCheck={howToCheck}
      finalFocus={() => (goesToTitle() ? titleRef.current : true)}
      danger={danger}
    />
  )
}
