import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { Input } from '@/ui/shadcn/input'
import { Label } from '@/ui/shadcn/label'

type Props = Omit<ComponentProps<typeof Input>, 'id' | 'className'> & {
  id: string
  label: string
  error?: string
  /** 오류가 생긴 즉시 읽게 한다. 위쪽 요약이 대신 읽히는 화면에서는 끈다. */
  announceError?: boolean
  help?: string
  /** 이름 옆에 "(필수)"를 보인다. */
  showRequired?: boolean
}

/** 로그인과 필수 변경의 입력 칸. 보내는 동안은 readOnly로 막아 초점을 잃지 않게 한다. */
export function TextField({ id, label, error, announceError = true, help, showRequired, ...input }: Props) {
  const errorId = `${id}-error`
  const helpId = `${id}-help`
  const describedBy = [error && errorId, help && helpId].filter(Boolean).join(' ')
  return (
    <div className="flex flex-col gap-gym-8">
      <Label htmlFor={id} className="gap-gym-4 text-gym-label-14 font-bold">
        {label}
        {showRequired && <span className="font-normal text-gym-muted"> (필수)</span>}
      </Label>
      <Input
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cn(
          'h-auto min-h-gym-field-height rounded-gym-16 border-gym-control border-gym-disabled bg-gym-surface px-gym-16 text-gym-body-16 transition-none',
          'focus-visible:border-gym-disabled focus-visible:ring-0 aria-invalid:border-gym-warn aria-invalid:ring-0',
          'read-only:cursor-not-allowed read-only:bg-gym-disabled-bg read-only:text-gym-disabled-text',
        )}
      />
      {(error || help) && (
        <div className={cn('flex flex-col text-gym-label-14', showRequired ? 'gap-gym-2' : 'gap-gym-8')}>
          {error && (
            <p id={errorId} role={announceError ? 'alert' : undefined} className="font-semibold text-gym-warn">
              {error}
            </p>
          )}
          {help && (
            <p id={helpId} className="text-gym-muted">
              {help}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
