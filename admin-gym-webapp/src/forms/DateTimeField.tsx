import type { FieldValues } from 'react-hook-form'
import { cn } from '@/lib/utils'
import { BOX, BOX_OFF } from '@/ui/box-look'
import { FieldShell } from './FieldShell'
import { LAST_DATE } from './rules'
import { describedBy, useField, type FieldProps } from './use-field'

type Props<T extends FieldValues> = FieldProps<T> & {
  /** 다른 값 때문에 쓰지 않는 칸 */
  off?: boolean
  /** 막은 까닭이 있는 곳의 id */
  offBy?: string
}

/** 날짜 칸. 값은 YYYY-MM-DD이고 다 고르지 않았으면 비어 있다. */
export function DateField<T extends FieldValues>(props: Props<T>) {
  // 최댓값이 없으면 연도 칸이 여섯 자리까지 받아, 이어 칠 때 월로 넘어가지 않는다.
  return <PickerField {...props} type="date" max={LAST_DATE} />
}

/** 시각 칸. 값은 HH:MM이다. 날짜와 함께 koreanInstant로 보낼 시각을 만든다. */
export function TimeField<T extends FieldValues>(props: Props<T>) {
  return <PickerField {...props} type="time" className="max-w-gym-short-field" />
}

/** 날짜와 시각을 한 칸에서 고른다. 값은 YYYY-MM-DDTHH:MM이고 다 고르지 않았으면 비어 있다. */
export function DateTimeField<T extends FieldValues>(props: Props<T>) {
  return <PickerField {...props} type="datetime-local" max={`${LAST_DATE}T23:59`} />
}

function PickerField<T extends FieldValues>({
  label,
  required,
  off,
  offBy,
  type,
  max,
  className,
  ...props
}: Props<T> & { type: 'date' | 'time' | 'datetime-local'; max?: string; className?: string }) {
  const field = useField(props)
  const { id, value, onChange, onBlur, error, busy } = field
  return (
    <FieldShell {...field} label={label} required={required}>
      <input
        id={id}
        type={type}
        max={max}
        value={value as string}
        onChange={onChange}
        onBlur={onBlur}
        readOnly={busy}
        disabled={off}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { ...field, offBy })}
        className={cn(BOX, BOX_OFF, 'appearance-none', className)}
      />
    </FieldShell>
  )
}
