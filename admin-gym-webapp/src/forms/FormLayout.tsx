import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { FullPane } from '@/ui/FullPane'
import { FormBusy } from './use-field'

/**
 * 입력 화면의 자리. 제목, 안내, FormBody를 차례로 둔다. PC에서 너무 넓어지지 않는다. 칸이 몇 개뿐이면 narrow를 준다.
 * 폼 대신 읽는 중이나 오류를 보일 때는 본문 전체를 쓴다. 그 안내는 Plate로 감싼다.
 */
export function FormPane({ narrow, children }: { narrow?: boolean; children: ReactNode }) {
  return (
    <FullPane>
      <div
        className={cn(
          'flex w-full flex-1 flex-col gap-gym-16 sm:flex-none',
          narrow ? 'has-[form]:max-w-gym-dialog-width' : 'has-[form]:max-w-gym-form-width',
        )}
      >
        {children}
      </div>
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
