import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { FieldValues } from 'react-hook-form'
import { cn } from '@/lib/utils'
import { BOX, MARK } from '@/ui/box-look'
import { FieldShell } from './FieldShell'
import { describedBy, useField, type FieldProps } from './use-field'

export type Option = { id: string; name: string }
/** 고르기 쉽게 이름으로 묶은 것. 묶음은 고를 수 없다. */
export type OptionGroup = { name: string; options: Option[] }

/** 고르지 않았을 때 보이는 말 */
const NOT_PICKED = '골라 주세요'

/** 목록에서 하나 고르기. 값은 고른 것의 id이고 고르지 않았으면 빈 글자다. off면 고른 것을 보이기만 한다. */
export function SelectField<T extends FieldValues>({
  label,
  required,
  options,
  none = NOT_PICKED,
  off,
  offBy,
  ...props
}: FieldProps<T> & {
  options: (Option | OptionGroup)[]
  /** 고르지 않는 것도 뜻이 있을 때 그 이름. 예: 전체 */
  none?: string
  off?: boolean
  /** 막은 까닭이 있는 곳의 id */
  offBy?: string
}) {
  const field = useField(props)
  const { id, value, onChange, onBlur, error, busy } = field
  return (
    <FieldShell {...field} label={label} required={required}>
      <div className="relative">
        <select
          id={id}
          value={value as string}
          onChange={onChange}
          onBlur={onBlur}
          disabled={busy || off}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, { ...field, offBy })}
          className={cn(BOX, SELECT_OFF, 'appearance-none pr-11')}
        >
          <option value="">{none}</option>
          {options.map((it) =>
            'options' in it ? (
              <optgroup key={it.name} label={it.name}>
                {it.options.map(toOption)}
              </optgroup>
            ) : (
              toOption(it)
            ),
          )}
        </select>
        <ChevronDown
          aria-hidden="true"
          strokeWidth={1.8}
          className="pointer-events-none absolute top-1/2 right-gym-16 size-gym-icon-16 -translate-y-1/2"
        />
      </div>
    </FieldShell>
  )
}

const toOption = ({ id, name }: Option) => (
  <option key={id} value={id}>
    {name}
  </option>
)

/** select는 readOnly가 없는데도 :read-only에 걸려 늘 막힌 모양이 된다. */
const SELECT_OFF = 'disabled:cursor-not-allowed disabled:bg-gym-disabled-bg disabled:text-gym-disabled-text disabled:opacity-100'

/** 설명이 붙은 큰 줄에서 하나 고르기. 처음에는 아무것도 골라 두지 않는다. off인 줄은 고를 수 없고 text에 까닭을 적는다. */
export function ChoiceField<T extends FieldValues>({
  label,
  required,
  options,
  ...props
}: FieldProps<T> & { options: (Option & { text?: string; off?: boolean })[] }) {
  const field = useField(props)
  const { id, value, onChange, onBlur, busy } = field
  return (
    <FieldShell {...field} label={label} required={required} group>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-gym-8">
        {options.map((option) => {
          const picked = value === option.id
          const off = busy || option.off
          return (
            <label
              key={option.id}
              className={cn(
                'relative flex min-h-gym-field-height cursor-pointer items-start gap-gym-10 rounded-gym-16 border-gym-control border-gym-disabled bg-gym-surface px-gym-16 pt-3.5 pb-gym-10',
                off && 'cursor-not-allowed bg-gym-disabled-bg text-gym-disabled-text',
                picked && 'border-gym-accent bg-gym-accent-soft',
              )}
            >
              <input
                type="radio"
                name={id}
                checked={picked}
                disabled={off}
                onChange={() => onChange(option.id)}
                onBlur={onBlur}
                className={cn(MARK, 'mt-gym-2')}
              />
              <span className="min-w-0">
                <span className="block font-semibold">{option.name}</span>
                {option.text && (
                  <span className={cn('block text-gym-small-13', !off && 'text-gym-muted')}>{option.text}</span>
                )}
              </span>
            </label>
          )
        })}
      </div>
    </FieldShell>
  )
}

/** 여러 개 고르기. 값은 고른 id의 배열이고 options의 순서다. 휴대폰에서는 눌러서 편다. */
export function ChecksField<T extends FieldValues>({
  label,
  required,
  options,
  ...props
}: FieldProps<T> & { options: Option[] }) {
  const field = useField(props)
  const { id, onChange, onBlur, error, busy } = field
  const value = field.value as string[]
  const [open, setOpen] = useState(false)
  const picked = options.filter((option) => value.includes(option.id))

  function toggle(option: Option) {
    const next = value.includes(option.id) ? picked.filter((it) => it !== option) : [...picked, option]
    onChange(options.filter((it) => next.includes(it)).map((it) => it.id))
  }

  return (
    <FieldShell {...field} label={label} required={required} group>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        // 보이는 글만으로는 무엇을 고르는지 모른다.
        aria-description={`${label} 고르기`}
        onClick={() => setOpen(!open)}
        className={cn(
          BOX,
          'flex items-center justify-between gap-gym-8 text-left sm:hidden',
          busy && 'cursor-not-allowed bg-gym-disabled-bg text-gym-disabled-text',
          error && 'border-gym-warn',
        )}
      >
        {picked.map(({ name }) => name).join(', ') || NOT_PICKED}
        <ChevronDown aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-16 shrink-0" />
      </button>
      <div
        id={`${id}-list`}
        className={cn(
          'grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-gym-16 max-sm:rounded-gym-16 max-sm:bg-gym-bg max-sm:px-gym-16 max-sm:py-gym-4',
          !open && 'max-sm:hidden',
        )}
      >
        {options.map((option) => (
          <label
            key={option.id}
            className="relative flex min-h-gym-touch-min cursor-pointer items-center gap-gym-8"
          >
            <input
              type="checkbox"
              checked={value.includes(option.id)}
              disabled={busy}
              onChange={() => toggle(option)}
              onBlur={onBlur}
              className={MARK}
            />
            {option.name}
          </label>
        ))}
      </div>
    </FieldShell>
  )
}
