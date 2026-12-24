import { useId, type Ref } from 'react'
import { cn } from '@/lib/utils'
import { AREA, BOX, BOX_OFF } from './box-look'

type Props = {
  value: string
  onChange: (value: string) => void
  /** 비운 채 실행했다. */
  missing: boolean
  busy?: boolean
  /** 비워도 되면 false다. */
  required?: boolean
  /** 직원이 적는 칸. 누가 볼 수 있는지의 안내는 앱 관리자에게만 한다. */
  byStaff?: boolean
  ref?: Ref<HTMLTextAreaElement>
}

/** 변경의 사유. 보낼 때 앞뒤 공백을 빼고, 꼭 있어야 하는데 비었으면 보내지 않는다. 확인창에서는 ConfirmDialog의 needsReason이 맡는다. */
export function ReasonField({ value, onChange, missing, busy, required = true, byStaff, ref }: Props) {
  const id = useId()
  const [errorId, helpId] = [`${id}-error`, `${id}-help`]
  return (
    <div className="flex flex-col gap-gym-8 text-gym-label-14">
      <label htmlFor={id} className="font-bold">
        사유 <span className="font-normal text-gym-muted">{required ? '(필수)' : '(선택)'}</span>
      </label>
      <textarea
        ref={ref}
        id={id}
        rows={3}
        value={value}
        readOnly={busy}
        aria-invalid={missing || undefined}
        aria-describedby={[missing && errorId, !byStaff && helpId].filter(Boolean).join(' ') || undefined}
        onChange={(event) => onChange(event.target.value)}
        className={cn(BOX, BOX_OFF, AREA)}
      />
      {missing && (
        <p id={errorId} role="alert" className="font-semibold text-gym-warn">
          사유를 적어 주세요.
        </p>
      )}
      {!byStaff && (
        <div id={helpId} className="text-gym-muted">
          <p>이 센터의 최고 관리자와 앱 관리자가 볼 수 있어요.</p>
          <p>개인정보와 비밀번호는 적지 마세요.</p>
        </div>
      )}
    </div>
  )
}
