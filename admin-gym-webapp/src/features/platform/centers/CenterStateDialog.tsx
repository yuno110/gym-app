import type { RefObject } from 'react'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { RESUME_EFFECTS, suspendLimits, WORDS } from './center-state'
import { CHECK_RECORDS, stateName } from './center-text'
import type { CenterStateDialogState } from './use-center-state'

type Props = {
  dialog: CenterStateDialogState
  /** 여는 버튼이 바뀌거나 막혔을 때 초점을 받을 상세의 제목 */
  titleRef: RefObject<HTMLElement | null>
}

/** 센터를 정지하거나 복구하는 확인창. 사유는 늘 받는다. */
export function CenterStateDialog({ dialog, titleRef }: Props) {
  const { open, asked, command, rejected, close, send, goesToTitle } = dialog
  if (!asked) return null
  const { action, center } = asked
  const suspends = action === 'suspend'
  return (
    <ConfirmDialog
      title={suspends ? '센터를 정지할까요?' : '센터를 복구할까요?'}
      open={open}
      onClose={close}
      command={command}
      onRun={send}
      words={WORDS[action]}
      facts={[
        { name: '센터', lines: [center.name] },
        { name: '주소', lines: [center.address] },
        { name: '센터 번호', lines: [center.centerId] },
        { name: '지금 상태', lines: [stateName(center.centerStatus)] },
      ]}
      effects={
        suspends
          ? { title: '정지하면', lines: suspendLimits(center.headIssued) }
          : { title: '복구하면', lines: RESUME_EFFECTS }
      }
      needsReason
      rejected={rejected}
      howToCheck="센터 상태를 확인해 보고,"
      lastResort={CHECK_RECORDS}
      finalFocus={() => (goesToTitle() ? titleRef.current : true)}
      danger={suspends}
    />
  )
}
