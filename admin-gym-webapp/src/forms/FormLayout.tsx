import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { FullPane } from '@/ui/FullPane'
import { FormBusy } from './use-field'

/** 입력 화면의 자리. 제목, 안내, FormBody를 차례로 둔다. PC에서 너무 넓어지지 않는다. */
export function FormPane({ children }: { children: ReactNode }) {
  return (
    <FullPane>
      <div className="flex w-full max-w-gym-form-width flex-1 flex-col gap-gym-16 sm:flex-none">{children}</div>
    </FullPane>
  )
}

type BodyProps = Omit<ComponentProps<'form'>, 'noValidate' | 'className'> & {
  /** 보내는 중. 안의 칸을 모두 막는다. */
  busy: boolean
}

/** 폼. ErrorSummary, FormColumns, FormBar를 차례로 둔다. */
export function FormBody({ busy, children, ...props }: BodyProps) {
  return (
    <FormBusy value={busy}>
      <form {...props} noValidate className="flex flex-1 flex-col gap-gym-20 sm:flex-none">
        {children}
      </form>
    </FormBusy>
  )
}

/** 넓으면 두 열, 자리가 모자라면 한 열. 안에 Panel을 둔다. */
export function FormColumns({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] items-start gap-gym-20">{children}</div>
  )
}

/** Panel 안에 칸을 쌓는다. pair면 넓은 화면에서 두 칸을 나란히 둔다. */
export function Fields({ pair, children }: { pair?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'grid gap-gym-20',
        pair ? 'items-start sm:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]' : 'mt-gym-12',
      )}
    >
      {children}
    </div>
  )
}
