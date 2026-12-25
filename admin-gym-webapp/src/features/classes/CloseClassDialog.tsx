import type { ComponentProps } from 'react'
import type { CommandState } from '@/command/use-command'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import type { Fact } from '@/ui/FactGrid'
import { endLabel, momentLabel } from './class-phase'
import { CLOSE_WORDS, type CloseTarget } from './close-body'
import type { CloseClass } from './use-close-class'

const EFFECTS = {
  title: '폐강하면',
  lines: [
    '되돌릴 수 없어요.',
    '확정 예약이 모두 취소되고 예약마다 횟수가 1회 복구돼요. 기간제 수강권은 횟수가 바뀌지 않아요.',
    '출석을 체크한 예약도 함께 취소돼요.',
    '대기는 모두 끝나요.',
    '예약하거나 대기한 회원에게 폐강 알림이 가요. 연결이 끊긴 회원에게는 가지 않아요.',
    '회원의 취소 가능 횟수는 줄지 않아요.',
  ],
}
const REASON_AGAIN = [{ title: '사유를 다시 적어 주세요', text: CLOSE_WORDS.notDone }]

type Props = Pick<ComponentProps<typeof ConfirmDialog>, 'finalFocus'> & { dialog: CloseClass['dialog'] }

/** AW-22 폐강 확인창. 창을 연 때 새로 읽은 수업과 인원을 보인다. */
export function CloseClassDialog({ dialog, finalFocus }: Props) {
  const { open, asked, command, rejected, reasonRefused, needsReason, close, send, retry } = dialog
  if (!asked) return null
  const { step, target } = asked
  const isReading = step === 'reading' || step === 'failed' || step === 'retrying'
  return (
    <ConfirmDialog
      title="수업을 폐강할까요?"
      open={open}
      onClose={close}
      command={command}
      onRun={send}
      words={CLOSE_WORDS}
      reading={
        isReading
          ? {
              title: '수업 정보를 불러오고 있어요',
              failed:
                step === 'reading'
                  ? undefined
                  : { title: '수업 정보를 불러오지 못했어요', retrying: step === 'retrying', onRetry: retry },
            }
          : undefined
      }
      stage={reasonRefused ? 'reason' : 'form'}
      heads={reasonRefused ? REASON_AGAIN : undefined}
      facts={target ? factsOf(target) : undefined}
      effects={target ? EFFECTS : undefined}
      needsReason={needsReason}
      rejected={rejected}
      howToCheck="수업 상태를 확인해 보고,"
      finalFocus={finalFocus}
      danger
    />
  )
}

const REFUSED: CommandState = { kind: 'rejected', code: 'STATE_CHANGED' }

/** 정지됐는지 모르는 채 창을 닫았으면 상세의 위쪽에서 다시 확인한다. */
export function CloseUnsure({ id, close }: { id: string; close: CloseClass }) {
  if (!close.unsure || close.dialog.open) return null
  return <CommandNotice id={id} state={REFUSED} words={CLOSE_WORDS} rejected={close.notice} howToCheck="" />
}

function factsOf({ title, startsAt, endsAt, confirmed, waiting }: CloseTarget): Fact[] {
  const when = `${momentLabel(startsAt)}~${endLabel(startsAt, endsAt)}`
  return [
    { name: '수업', lines: title === undefined ? [when] : [title, when] },
    { name: '인원', lines: [`확정 ${confirmed}명, 대기 ${waiting}명`], help: '이 창을 연 때의 인원이에요.' },
  ]
}
