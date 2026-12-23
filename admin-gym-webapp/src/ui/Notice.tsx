import { CircleAlert } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import { cn } from '@/lib/utils'

type Props = {
  title: string
  children?: ReactNode
  /** warn은 오류다. 나타나는 즉시 읽힌다. */
  tone?: 'plain' | 'warn'
  id?: string
  /** 초점을 옮길 수 있게 할 때만 준다. */
  ref?: Ref<HTMLDivElement>
}

/** 화면 위쪽이나 해당 자리에 두는 안내 상자 */
export function Notice({ title, children, tone = 'plain', id, ref }: Props) {
  const warn = tone === 'warn'
  return (
    <div
      ref={ref}
      id={id}
      role={warn ? 'alert' : 'status'}
      tabIndex={ref ? -1 : undefined}
      className={cn(
        'flex items-start gap-gym-10 rounded-gym-16 px-gym-16 py-gym-12 text-gym-label-14',
        warn ? 'bg-gym-warn-soft' : 'bg-gym-fill',
      )}
    >
      <CircleAlert
        aria-hidden="true"
        strokeWidth={1.8}
        className={cn('size-gym-icon-20 shrink-0', warn && 'text-gym-warn')}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-gym-2">
        <p className="font-bold">{title}</p>
        {children}
      </div>
    </div>
  )
}
