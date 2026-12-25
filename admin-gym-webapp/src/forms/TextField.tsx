import type { ComponentProps } from 'react'
import type { FieldValues } from 'react-hook-form'
import { countChars, trimEnds } from '@/lib/text'
import { cn } from '@/lib/utils'
import { AREA, BOX, BOX_OFF } from '@/ui/box-look'
import { FieldShell } from './FieldShell'
import { tooLong } from './rules'
import { describedBy, useField, type FieldProps } from './use-field'

type Props<T extends FieldValues> = FieldProps<T> &
  Pick<ComponentProps<'input'>, 'autoComplete' | 'autoCapitalize' | 'spellCheck'> & {
    /** 글자 수 상한. 칸 아래에 "3 / 100자"가 보이고, 넘으면 내기 전에도 바로 알린다. */
    max: number
    /** 앞뒤 공백을 빼고 보내는 칸. 뺀 글자로 센다. */
    trims?: boolean
    /** 여러 줄 */
    area?: boolean
    /** 여러 줄일 때 처음에 보일 줄 수 */
    rows?: number
  }

/** 글자 칸과 여러 줄 칸 */
export function TextField<T extends FieldValues>({
  label,
  required,
  max,
  trims,
  area,
  rows = 4,
  autoComplete = 'off',
  autoCapitalize,
  spellCheck,
  ...props
}: Props<T>) {
  const { id, wrapper, value, onChange, onBlur, error: problem, help, busy } = useField(props)
  const text = value as string
  const length = countChars(trims ? trimEnds(text) : text)
  const over = length > max
  const error = problem ?? (over ? tooLong(label, max) : undefined)
  const input = {
    id,
    value: text,
    onChange,
    onBlur,
    autoComplete,
    autoCapitalize,
    spellCheck,
    readOnly: busy,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy(id, { error, help }),
  }
  const count = { text: `${length.toLocaleString('ko-KR')} / ${max.toLocaleString('ko-KR')}자`, over }
  return (
    <FieldShell {...{ id, wrapper, label, required, error, help, count }}>
      {area ? (
        <textarea {...input} rows={rows} className={cn(BOX, BOX_OFF, AREA)} />
      ) : (
        <input {...input} type="text" className={cn(BOX, BOX_OFF)} />
      )}
    </FieldShell>
  )
}
