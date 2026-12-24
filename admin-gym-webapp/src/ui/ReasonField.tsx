import { useId, type Ref } from 'react'
import { cn } from '@/lib/utils'
import { AREA, BOX, BOX_OFF } from './box-look'

type Props = {
  value: string
  onChange: (value: string) => void
  /** 비운 채 실행했다. */
  missing: boolean
  busy?: boolean
  ref?: Ref<HTMLTextAreaElement>
}

/** 앱 관리자의 사유. 보낼 때 앞뒤 공백을 빼고, 비었으면 보내지 않는다. 확인창에서는 ConfirmDialog의 needsReason이 맡는다. */
export function ReasonField({ value, onChange, missing, busy, ref }: Props) {
  const id = useId()
  const [errorId, helpId] = [`${id}-error`, `${id}-help`]
  return (
    <div className="flex flex-col gap-gym-8 text-gym-label-14">
      <label htmlFor={id} className="font-bold">
        사유 <span className="font-normal text-gym-muted">(필수)</span>
      </label>
      <textarea
        ref={ref}
        id={id}
        rows={3}
        value={value}
        readOnly={busy}
        aria-invalid={missing || undefined}
        aria-describedby={missing ? `${errorId} ${helpId}` : helpId}
        onChange={(event) => onChange(event.target.value)}
        className={cn(BOX, BOX_OFF, AREA)}
      />
      {missing && (
        <p id={errorId} role="alert" className="font-semibold text-gym-warn">
          사유를 적어 주세요.
        </p>
      )}
      <div id={helpId} className="text-gym-muted">
        <p>이 센터의 최고 관리자와 앱 관리자가 볼 수 있어요.</p>
        <p>개인정보와 비밀번호는 적지 마세요.</p>
      </div>
    </div>
  )
}
