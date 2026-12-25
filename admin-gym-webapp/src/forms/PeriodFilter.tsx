import type { ReactNode } from 'react'
import type { Control, FieldPath, UseFormSetFocus } from 'react-hook-form'
import { ActionButton } from '@/ui/ActionButton'
import { Notice } from '@/ui/Notice'
import { DateField } from './DateTimeField'
import { ErrorSummary } from './ErrorSummary'
import { FormBody } from './FormLayout'
import type { Period } from './period'

type Noun = '이력' | '기록'

type Props<T extends Period> = {
  /** 무엇을 고르는지. 버튼과 안내의 말이 된다. */
  noun: Noun
  control: Control<T>
  setFocus: UseFormSetFocus<T>
  onSubmit: () => void
  /** 고친 조건이 아래에 보이는 것과 다르다. */
  edited: boolean
  /** 기간 뒤에 둘 고르기. 하나 또는 둘이고, 하나하나를 FilterSlot에 넣는다. */
  children: ReactNode
  /** 고르기가 둘일 때 */
  two?: boolean
}

/** 기간과 조건을 고르는 흰 판. 누르기 전에는 고른 것이 아래의 내용에 닿지 않는다. */
export function PeriodFilter<T extends Period>({ noun, control, setFocus, onSubmit, edited, children, two }: Props<T>) {
  return (
    <div className="rounded-gym-20 bg-gym-surface p-gym-16 sm:px-gym-24 sm:pt-gym-20 sm:pb-gym-24 lg:max-xl:px-gym-20">
      <FormBody
        busy={false}
        aria-label={`${noun} 고르기`}
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <ErrorSummary control={control} setFocus={setFocus} />
        <div className="@container">
          <div className="flex flex-col gap-gym-16 sm:flex-row sm:flex-wrap sm:items-start">
            <FilterSlot>
              <DateField control={control} name={'from' as FieldPath<T>} label="시작일" required deps={['to' as FieldPath<T>]} />
            </FilterSlot>
            <FilterSlot>
              <DateField control={control} name={'to' as FieldPath<T>} label="종료일" required />
            </FilterSlot>
            {children}
            {/* 한 줄에 있으면 칸 아래에 오류가 나와도 입력과 버튼의 밑이 나란하다. */}
            <ActionButton type="submit" tone="primary" className={two ? BESIDE_FOUR : BESIDE_THREE}>
              {noun} 보기
            </ActionButton>
          </div>
        </div>
        {edited && (
          <p role="status" className="text-gym-label-14 text-gym-muted">
            아래는 바꾸기 전에 고른 조건의 {noun}이에요. 바꾼 조건으로 보려면 “{noun} 보기”를 눌러 주세요.
          </p>
        )}
      </FormBody>
    </div>
  )
}

/** 버튼이 고르기와 한 줄에 놓이는 너비에서만 버튼을 입력의 밑에 맞춘다. 버튼만 다음 줄로 가는 너비에서는 띄우지 않는다. */
const BESIDE_THREE =
  'sm:@max-[632px]:mt-[calc(var(--gym-label-14-lh)+var(--gym-space-8)+var(--gym-field-height)-var(--gym-touch-min))] @min-[750px]:mt-[calc(var(--gym-label-14-lh)+var(--gym-space-8)+var(--gym-field-height)-var(--gym-touch-min))]'
const BESIDE_FOUR =
  'sm:@min-[534px]:@max-[848px]:mt-[calc(var(--gym-label-14-lh)+var(--gym-space-8)+var(--gym-field-height)-var(--gym-touch-min))] @min-[966px]:mt-[calc(var(--gym-label-14-lh)+var(--gym-space-8)+var(--gym-field-height)-var(--gym-touch-min))]'

export const FilterSlot = ({ children }: { children: ReactNode }) => <div className="sm:flex-[0_1_200px]">{children}</div>

/** 오늘까지 보던 중에 자정을 넘겼다. 저절로 다시 읽지 않고 누르게 한다. */
export function DayPassedNotice({ noun, to, onShowToday }: { noun: Noun; to: string; onShowToday: () => void }) {
  return (
    <Notice tone="surface" title="날짜가 바뀌었어요" action={<ActionButton onClick={onShowToday}>오늘까지 보기</ActionButton>}>
      <p>
        아래는 {to}까지의 {noun}이에요.
      </p>
    </Notice>
  )
}
