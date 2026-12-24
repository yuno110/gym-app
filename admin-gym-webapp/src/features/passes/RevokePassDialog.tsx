import type { RefObject } from 'react'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { revokeEffects, revokeFacts } from './revoke-impact'
import { REVOKE, type RevokePass } from './use-revoke-pass'

type Props = {
  dialog: RevokePass['dialog']
  /** 여는 버튼이 사라졌을 때 초점을 받을 상세의 제목 */
  titleRef: RefObject<HTMLElement | null>
}

/** AW-31 수강권 회수의 확인창. useRevokePass와 함께 쓴다. */
export function RevokePassDialog({ dialog, titleRef }: Props) {
  const { open, asked, command, rejected, reasonRefused, byAppAdmin, close, send, goesToTitle } = dialog
  if (!asked) return null
  return (
    <ConfirmDialog
      title="수강권을 회수할까요?"
      open={open}
      onClose={close}
      command={command}
      onRun={send}
      words={REVOKE}
      stage={reasonRefused ? 'again' : 'form'}
      heads={reasonRefused ? [{ title: '사유를 다시 적어 주세요', text: REVOKE.notDone }] : undefined}
      facts={revokeFacts(asked)}
      effects={{ title: '회수하면', lines: revokeEffects(asked) }}
      needsReason={byAppAdmin}
      rejected={rejected}
      howToCheck="수강권을 다시 읽어 회수됨으로 바뀌었는지 확인해 주세요."
      finalFocus={() => (goesToTitle() ? titleRef.current : true)}
      danger
    />
  )
}
