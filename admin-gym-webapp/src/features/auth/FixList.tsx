import { useEffect, useRef } from 'react'
import type { FieldErrors, FieldPath, FieldValues, UseFormSetFocus } from 'react-hook-form'
import { Notice } from '@/ui/Notice'

type Props<T extends FieldValues> = {
  /** 보일 차례 */
  names: readonly FieldPath<T>[]
  errors: FieldErrors<T>
  submitCount: number
  setFocus: UseFormSetFocus<T>
}

/**
 * 비밀번호 폼의 고칠 곳. 틀린 채 내면 초점을 받고, 한 줄을 누르면 그 칸으로 간다. useForm에는 shouldFocusError: false를 준다.
 * 서버가 거절한 이유(type이 server)는 칸에만 보이고, 화면 검사에 걸린 것만 모은다.
 */
export function FixList<T extends FieldValues>({ names, errors, submitCount, setFocus }: Props<T>) {
  const summary = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (submitCount > 0) summary.current?.focus()
  }, [submitCount])

  const listed = names.filter((name) => errors[name] && errors[name].type !== 'server')
  if (listed.length === 0) return null
  return (
    <Notice ref={summary} tone="warn" title="고칠 곳이 있어요">
      <ul>
        {listed.map((name) => (
          <li key={name}>
            <button
              type="button"
              onClick={() => setFocus(name)}
              className="min-h-gym-touch-min text-left underline underline-offset-3"
            >
              {errors[name]?.message as string}
            </button>
          </li>
        ))}
      </ul>
    </Notice>
  )
}
