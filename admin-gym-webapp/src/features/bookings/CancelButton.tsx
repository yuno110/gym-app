import { ActionButton } from '@/ui/ActionButton'

type Props = {
  /** 누구의 어느 예약인지. 화면에는 "대리 취소"만 보인다. */
  subject: string
  busy: boolean
  /** 막힌 까닭이 있는 곳의 id. 막지 않으면 비운다. */
  blockedBy?: string
  id?: string
  onPress: () => void
}

/** 예약 줄에서 대리 취소 창을 여는 버튼. 600px부터는 줄의 오른쪽 끝에 글자만 보인다. */
export function CancelButton({ subject, busy, blockedBy, id, onPress }: Props) {
  return (
    <ActionButton
      id={id}
      tone="danger"
      busy={busy}
      blocked={blockedBy !== undefined}
      aria-label={`${subject} 대리 취소`}
      aria-describedby={blockedBy}
      onClick={onPress}
      className="shrink-0 sm:border-transparent sm:bg-transparent sm:pr-0 sm:pl-gym-12 sm:hover:bg-transparent sm:aria-disabled:border-transparent sm:aria-disabled:bg-transparent"
    >
      대리 취소
    </ActionButton>
  )
}
