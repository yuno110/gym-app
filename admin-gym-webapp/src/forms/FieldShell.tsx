import type { ReactNode, Ref } from 'react'
import { cn } from '@/lib/utils'
import { describedBy } from './use-field'

type Props = {
  id: string
  wrapper: Ref<HTMLElement>
  label: string
  required?: boolean
  error?: string
  help?: string
  /** 오른쪽 아래의 글자 수 */
  count?: { text: string; over: boolean }
  /** 고를 것이 여러 개인 칸. 이름이 legend가 된다. */
  group?: boolean
  children: ReactNode
}

/** 칸의 이름, 입력, 그 아래의 오류·도움말·글자 수 */
export function FieldShell({ id, wrapper, label, required, error, help, count, group, children }: Props) {
  const name = (
    <>
      {label}
      {required !== undefined && (
        <span className="font-normal text-gym-muted"> {required ? '(필수)' : '(선택)'}</span>
      )}
    </>
  )
  const foot = (error || help || count) && (
    <div className="flex flex-wrap justify-between gap-x-gym-12 gap-y-gym-2 text-gym-label-14">
      {error && (
        <p id={`${id}-error`} className="min-w-0 flex-[1_1_200px] font-semibold text-gym-warn">
          {error}
        </p>
      )}
      {help && (
        <p id={`${id}-help`} className={cn('min-w-0 flex-[1_1_200px] text-gym-muted', error && 'basis-full')}>
          {help}
        </p>
      )}
      {count && (
        <p className={cn('ml-auto text-gym-small-13 leading-5 text-gym-muted', count.over && 'text-gym-warn')}>
          <span className="sr-only">글자 수 </span>
          {count.text}
        </p>
      )}
    </div>
  )
  if (group) {
    return (
      <fieldset
        ref={wrapper as Ref<HTMLFieldSetElement>}
        aria-describedby={describedBy(id, { error, help })}
        className="flex min-w-0 flex-col gap-gym-8"
      >
        {/* 띄우면 legend도 다른 칸의 이름과 같은 간격을 갖는다. */}
        <legend className="float-left w-full text-gym-label-14 font-bold">{name}</legend>
        {children}
        {foot}
      </fieldset>
    )
  }
  return (
    <div ref={wrapper as Ref<HTMLDivElement>} className="flex min-w-0 flex-col gap-gym-8">
      <label htmlFor={id} className="text-gym-label-14 font-bold">
        {name}
      </label>
      {children}
      {foot}
    </div>
  )
}
