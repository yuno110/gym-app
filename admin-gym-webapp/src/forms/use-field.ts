import { createContext, useContext, useId, useImperativeHandle, useRef } from 'react'
import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form'

/** 칸이 함께 받는 것 */
export type FieldProps<T extends FieldValues> = {
  /** useForm이 준 control */
  control: Control<T>
  name: FieldPath<T>
  label: string
  /** true면 (필수), false면 (선택)을 이름 옆에 보인다. 주지 않으면 표시하지 않는다. */
  required?: boolean
  help?: string
  /** 이 칸을 고치면 함께 다시 볼 칸. 예: 시작일을 고치면 종료일 */
  deps?: FieldPath<T>[]
}

/** 보내는 중이라 칸을 막는지. FormBody의 busy가 정한다. */
export const FormBusy = createContext(false)

/** 칸 하나를 폼에 잇는다. 오류 요약에서 누르면 칸 안의 보이는 첫 입력으로 초점이 간다. */
export function useField<T extends FieldValues>({ control, name, help, deps }: Omit<FieldProps<T>, 'label'>) {
  const { field, fieldState } = useController({ control, name, rules: deps && { deps } })
  const id = useId()
  const wrapper = useRef<HTMLElement>(null)
  useImperativeHandle(field.ref, () => ({ focus: () => focusInside(wrapper.current) }))
  return {
    id,
    wrapper,
    // 칸마다 값의 모양이 달라 여기서는 모른다. 칸이 자기 모양으로 읽는다.
    value: field.value as unknown,
    onChange: field.onChange,
    onBlur: field.onBlur,
    error: fieldState.error?.message,
    help,
    busy: useContext(FormBusy),
  }
}

/** 오류와 도움말의 id. 입력의 aria-describedby에 준다. offBy는 칸을 막은 까닭이 있는 곳의 id다. */
export const describedBy = (id: string, { error, help, offBy }: { error?: string; help?: string; offBy?: string }) =>
  [error && `${id}-error`, help && `${id}-help`, offBy].filter(Boolean).join(' ') || undefined

function focusInside(wrapper: HTMLElement | null) {
  const target = [...(wrapper?.querySelectorAll<HTMLElement>('input, textarea, select, button') ?? [])].find(
    (element) => element.checkVisibility() && !element.matches(':disabled'),
  )
  // 위아래에 붙어 있는 줄에 가리지 않게 가운데로 옮긴다.
  wrapper?.scrollIntoView({ block: 'center' })
  target?.focus({ preventScroll: true })
}
