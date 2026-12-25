import { useEffect, useRef } from 'react'
import { useFormState, type Control, type FieldPath, type FieldValues, type UseFormSetFocus } from 'react-hook-form'
import { Notice } from '@/ui/Notice'

/**
 * 고칠 곳의 요약. 폼의 맨 위에 둔다. 틀린 채 내면 초점을 받고, 한 줄을 누르면 그 칸으로 간다.
 * 순서는 defaultValues에 적은 차례다. useForm에는 shouldFocusError: false를 준다.
 */
export function ErrorSummary<T extends FieldValues>({
  control,
  setFocus,
  lineOf = (_, message) => message,
}: {
  control: Control<T>
  setFocus: UseFormSetFocus<T>
  /** 요약에서만 칸 아래와 다르게 말할 때 준다. 여러 칸의 말이 같으면 어느 칸인지 요약만 봐서는 모른다. */
  lineOf?: (name: string, message: string) => string
}) {
  const { errors, submitCount, defaultValues } = useFormState({ control })
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (submitCount > 0) ref.current?.focus()
  }, [submitCount])

  const problems = Object.keys(defaultValues ?? {}).flatMap((name) => {
    const message = errors[name]?.message
    return typeof message === 'string' ? [{ name: name as FieldPath<T>, message }] : []
  })
  if (submitCount === 0 || problems.length === 0) return null
  return (
    <Notice ref={ref} tone="warn" title="고칠 곳이 있어요">
      <ul>
        {problems.map(({ name, message }) => (
          <li key={name}>
            <button
              type="button"
              onClick={() => setFocus(name)}
              className="min-h-gym-touch-min text-left underline underline-offset-3"
            >
              {lineOf(name, message)}
            </button>
          </li>
        ))}
      </ul>
    </Notice>
  )
}
