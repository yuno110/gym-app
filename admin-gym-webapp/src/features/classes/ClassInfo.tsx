import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Panel } from '@/ui/Panel'
import { coachLabel, momentLabel, type AdminClass } from './class-phase'
import { ClassNewLink } from './ClassNewLink'

type Props = {
  id: string
  cls: AdminClass
  /** 1280px보다 좁을 때 펼쳤는지. 1280px부터는 늘 보인다. */
  open: boolean
  /** 수업 관리 권한이 있는지. 1280px보다 좁으면 버튼은 더보기 안에 있다. */
  canManage: boolean
}

/** 수업 정보. 1280px부터 명단 오른쪽에 두고, 그보다 좁으면 명단 위에 펼친다. */
export function ClassInfo({ id, cls, open, canManage }: Props) {
  return (
    <aside id={id} aria-label="수업 정보" className={cn('min-w-0 xl:col-start-2 xl:row-start-1 xl:block', !open && 'hidden')}>
      <Panel title="수업 정보">
        {cls.description && <p className="whitespace-pre-wrap">{cls.description}</p>}
        <dl className="mt-gym-12 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-gym-12">
          <Fact name="종류·강사" className="xl:hidden">
            {cls.classTypeName}, {coachLabel(cls.instructorName)}
          </Fact>
          <Fact name="예약 오픈">{momentLabel(cls.opensAt)}</Fact>
          <Fact name="예약 마감">{momentLabel(cls.bookingClosesAt)}</Fact>
          <Fact name="취소 마감">{momentLabel(cls.cancelClosesAt)}</Fact>
          <Fact name="시작 전 알림">{momentLabel(cls.remindAt)}</Fact>
        </dl>
        {canManage && (
          <div className="mt-gym-16 flex flex-col gap-gym-8 max-xl:hidden">
            <ClassNewLink address={{ copy: cls.classId }}>이 수업으로 새로 개설</ClassNewLink>
          </div>
        )}
      </Panel>
    </aside>
  )
}

function Fact({ name, className, children }: { name: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <dt className="text-gym-small-13 text-gym-muted">{name}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  )
}
