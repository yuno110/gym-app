import type { FieldValues } from 'react-hook-form'
import { cn } from '@/lib/utils'
import { BOX, BOX_OFF } from '@/ui/box-look'
import { FieldShell } from './FieldShell'
import { describedBy, useField, type FieldProps } from './use-field'

const HELP = '영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자예요. 대문자는 소문자로 바꿔 저장해요.'

/**
 * 새 직원 계정의 아이디. 적는 동안에는 글자를 바꾸지 않는다. 바꾸면 한글 입력기로 치던 글자가 깨진다.
 * 보내고 견줄 때 화면이 normalizeLoginId로 다듬고, 검사는 rules.ts의 loginIdProblem으로 한다.
 */
export function LoginIdField<T extends FieldValues>(props: Pick<FieldProps<T>, 'control' | 'name'>) {
  const { id, wrapper, value, onChange, onBlur, error, busy } = useField(props)
  return (
    <FieldShell {...{ id, wrapper, error }} label="아이디" required help={HELP}>
      <input
        id={id}
        type="text"
        value={value as string}
        onChange={onChange}
        onBlur={onBlur}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        readOnly={busy}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error, help: HELP })}
        className={cn(BOX, BOX_OFF)}
      />
    </FieldShell>
  )
}
