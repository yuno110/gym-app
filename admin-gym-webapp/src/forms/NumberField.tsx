import { useWatch, type FieldPath, type FieldValues } from 'react-hook-form'
import { cn } from '@/lib/utils'
import { BOX, BOX_OFF, MARK } from '@/ui/box-look'
import { FieldShell } from './FieldShell'
import { describedBy, useField, type FieldProps } from './use-field'

type None<T extends FieldValues> = { name: FieldPath<T>; label: string }

type Props<T extends FieldValues> = FieldProps<T> & {
  /** 칸 뒤의 단위: 회, 일, 명 */
  unit?: string
  /** 다른 값 때문에 쓰지 않는 칸. 비어 보이고 적던 값은 폼에 남는다. */
  off?: boolean
  /** "제한 없음"처럼 숫자 대신 고르는 체크. 폼에 참·거짓 값을 따로 둔다. 고르면 칸이 막힌다. */
  none?: None<T>
}

/** 숫자 칸. 값은 글자다. numberProblem으로 검사하고 toInteger로 바꿔 보낸다. */
export function NumberField<T extends FieldValues>({ label, required, unit, off, none, ...props }: Props<T>) {
  const { control, name } = props
  const field = useField(props)
  const { id, value, onChange, onBlur, error, busy } = field
  const noneValue: unknown = useWatch({ control, name: none?.name ?? name })
  const unused = off || (none !== undefined && noneValue === true)
  return (
    <FieldShell {...field} label={label} required={required}>
      <div className="flex items-center gap-gym-12">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={unused ? '' : (value as string)}
          onChange={onChange}
          onBlur={onBlur}
          readOnly={busy}
          disabled={unused}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, field)}
          className={cn(BOX, BOX_OFF, 'flex-[0_1_var(--gym-short-field)]')}
        />
        {unit && <span className="shrink-0 font-semibold">{unit}</span>}
        {none && <NoneCheck control={control} number={name} none={none} />}
      </div>
    </FieldShell>
  )
}

function NoneCheck<T extends FieldValues>({
  control,
  number,
  none,
}: Pick<FieldProps<T>, 'control'> & { number: FieldPath<T>; none: None<T> }) {
  const { value, onChange, onBlur, busy } = useField({ control, name: none.name, deps: [number] })
  return (
    <label className="relative inline-flex min-h-gym-touch-min shrink-0 cursor-pointer items-center gap-gym-8">
      <input
        type="checkbox"
        checked={value === true}
        disabled={busy}
        onChange={onChange}
        onBlur={onBlur}
        className={MARK}
      />
      {none.label}
    </label>
  )
}
