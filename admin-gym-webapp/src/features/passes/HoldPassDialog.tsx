import type { RefObject } from 'react'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { holdEffects, holdFacts, howToCheckHold } from './hold-form'
import { HOLD, type HoldPass } from './use-hold-pass'

type Props = {
  dialog: HoldPass['dialog']
  /** 입력이 사라졌을 때 초점을 받을 상세의 제목 */
  titleRef: RefObject<HTMLElement | null>
}

/** AW-31 대신 홀딩 신청의 확인창. useHoldPass와 함께 쓴다. */
export function HoldPassDialog({ dialog, titleRef }: Props) {
  const { open, asked, command, rejected, suspended, seesHistory, close, send, goesTo } = dialog
  if (!asked) return null
  return (
    <ConfirmDialog
      title="홀딩을 대신 신청할까요?"
      open={open}
      onClose={close}
      command={command}
      onRun={send}
      words={HOLD}
      facts={holdFacts(asked)}
      effects={{ title: '신청하면', lines: holdEffects(asked, suspended) }}
      rejected={rejected}
      howToCheck={howToCheckHold(seesHistory)}
      finalFocus={() => goesTo() ?? titleRef.current}
    />
  )
}
