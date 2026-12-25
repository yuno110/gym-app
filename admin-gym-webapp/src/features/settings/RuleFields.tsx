import type { Ref } from 'react'
import { useWatch, type Control } from 'react-hook-form'
import type { CenterSettings } from '../../../../contracts/generated/admin/types.gen.js'
import { Fields } from '@/forms/FormLayout'
import { NumberField } from '@/forms/NumberField'
import { describedBy, useField } from '@/forms/use-field'
import { cn } from '@/lib/utils'
import { BOX, BOX_OFF } from '@/ui/box-look'
import { Chip } from '@/ui/Chip'
import { Panel } from '@/ui/Panel'
import { isRuleChanged, ruleAmount, RULES, ruleSay, typedSay, type RuleName, type RulesForm } from './rules-form'

type Props = { control: Control<RulesForm>; now: CenterSettings }

/** 예약 규칙 다섯 칸. PC는 규칙마다 한 줄(이름, 현재값, 입력, 풀이), 휴대폰은 카드 한 장이다. */
export function RuleFields({ control, now }: Props) {
  return (
    <section
      aria-label="예약 규칙"
      className="max-sm:grid max-sm:gap-gym-8 sm:rounded-gym-20 sm:bg-gym-surface sm:px-gym-24 sm:pt-gym-20 sm:pb-gym-24 lg:max-xl:px-gym-20"
    >
      {RULES.map((rule) => (
        <RuleRow key={rule.name} control={control} now={now} rule={rule} />
      ))}
    </section>
  )
}

/** 예약 오픈과 예약 마감은 서로 견주므로 하나를 고치면 다른 칸의 오류도 다시 본다. */
const DEPS: Partial<Record<RuleName, RuleName[]>> = {
  openBeforeMin: ['bookBeforeMin'],
  bookBeforeMin: ['openBeforeMin'],
}

/** 센터를 만들 때의 예약 규칙 다섯 칸. 현재값이 없으므로 기본 정보 옆에 다른 칸과 같은 모양으로 쌓는다. 숫자를 적으면 뜻 자리에 풀이가 나온다. */
export function NewRuleFields({ control }: Pick<Props, 'control'>) {
  const form = useWatch({ control }) as RulesForm
  return (
    <Panel title="예약 규칙" aria-label="예약 규칙">
      <Fields>
        {RULES.map(({ name, label, mean, unit }) => (
          <NumberField
            key={name}
            control={control}
            name={name}
            label={label}
            required
            unit={unit}
            help={typedSay(name, form[name]) ?? mean}
            deps={DEPS[name]}
          />
        ))}
      </Fields>
    </Panel>
  )
}

/** 칸의 이름, 뜻, 현재값이 입력과 떨어져 있어 FieldShell을 쓰지 않는다. */
function RuleRow({ control, now, rule }: Props & { rule: (typeof RULES)[number] }) {
  const { name, label, mean, unit, help } = rule
  const { id, wrapper, value, onChange, onBlur, error, busy } = useField({ control, name, help, deps: DEPS[name] })
  const form = useWatch({ control }) as RulesForm
  const changed = isRuleChanged(name, form, now)
  const say = changed ? typedSay(name, form[name]) : undefined
  return (
    <div
      ref={wrapper as Ref<HTMLDivElement>}
      className={cn(
        "grid gap-x-gym-24 [grid-template-areas:'name''mean''now''box''foot''say'] max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:p-gym-16",
        "sm:grid-cols-[minmax(0,1fr)_128px_210px] sm:items-center sm:gap-y-gym-4 sm:py-gym-16 sm:[grid-template-areas:'name_now_box''mean_now_box''say_foot_foot'] sm:not-first:border-t sm:not-first:border-gym-line",
        "lg:grid-cols-[minmax(0,1fr)_136px_210px_190px] lg:[grid-template-areas:'name_now_box_say''mean_now_box_say''._._foot_foot']",
      )}
    >
      <label htmlFor={id} className="text-gym-body-16 font-bold [grid-area:name]">
        {label}
      </label>
      <p className="text-gym-label-14 text-gym-muted [grid-area:mean]">{mean}</p>
      <p id={`${id}-now`} className="[grid-area:now] max-sm:my-gym-8">
        <span className="text-gym-muted">현재값</span> <strong>{ruleAmount(rule, now[name])}</strong>{' '}
        <span className="text-gym-small-13 text-gym-muted max-sm:ml-gym-4 sm:block">{ruleSay(name, now[name])}</span>
      </p>
      <div className="flex items-center gap-gym-12 [grid-area:box]">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value as string}
          onChange={onChange}
          onBlur={onBlur}
          readOnly={busy}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${describedBy(id, { error, help }) ?? ''} ${id}-now`.trim()}
          className={cn(BOX, BOX_OFF, 'flex-[0_1_var(--gym-short-field)]')}
        />
        <span className="shrink-0 font-semibold">{unit}</span>
      </div>
      {(error || help) && (
        <div className="flex flex-col gap-gym-2 text-gym-label-14 [grid-area:foot] max-sm:mt-gym-8">
          {error && (
            <p id={`${id}-error`} className="font-semibold text-gym-warn">
              {error}
            </p>
          )}
          {help && (
            <p id={`${id}-help`} className="text-gym-muted">
              {help}
            </p>
          )}
        </div>
      )}
      {/* 적는 동안 풀이가 바뀌면 읽힌다. */}
      <p
        aria-live="polite"
        className="flex min-w-0 flex-wrap items-center gap-x-gym-8 gap-y-gym-4 text-gym-label-14 font-semibold [grid-area:say] not-empty:max-sm:mt-gym-8"
      >
        {changed && <Chip tone="accent">바꿈</Chip>}
        {say && <span>{say}</span>}
      </p>
    </div>
  )
}
