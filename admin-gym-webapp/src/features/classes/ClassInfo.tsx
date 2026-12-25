import type { ReactNode, Ref } from 'react'
import type { To } from 'react-router'
import { cn } from '@/lib/utils'
import { ManageLink } from '@/ui/ManageLink'
import { Panel } from '@/ui/Panel'
import { coachLabel, momentLabel, type AdminClass } from './class-phase'
import { ClassNewLink } from './ClassNewLink'
import { CloseClassSection, type CloseEntry } from './CloseClassButton'

type Props = {
  id: string
  /** 읽지 못했으면 없다. 그때도 폐강 버튼은 있다. */
  cls?: AdminClass
  /** 1280px보다 좁을 때 펼쳤는지. 1280px부터는 늘 보인다. */
  open: boolean
  /** 폐강 버튼. 수업 관리 권한이 없으면 비운다. 1280px보다 좁으면 수업 관리의 버튼은 더보기 안에 있다. */
  closing?: CloseEntry
  /** 수업 수정의 주소. 고칠 수 없는 수업이면 비운다. */
  editTo?: To
  closeRef: Ref<HTMLButtonElement>
}

/** 수업 정보. 1280px부터 명단 오른쪽에 두고, 그보다 좁으면 명단 위에 펼친다. */
export function ClassInfo({ id, cls, open, closing, editTo, closeRef }: Props) {
  return (
    <div
      id={id}
      className={cn(
        'flex min-w-0 flex-col gap-gym-32 xl:col-start-2 xl:row-start-1',
        !(open && cls) && 'max-xl:hidden',
        !cls && !closing && 'hidden',
      )}
    >
      {cls && (
        <aside aria-label="수업 정보">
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
            {closing && (
              <div className="mt-gym-16 flex flex-col gap-gym-8 max-xl:hidden">
                {editTo && <ManageLink to={editTo}>수정</ManageLink>}
                <ClassNewLink address={{ copy: cls.classId }}>이 수업으로 새로 개설</ClassNewLink>
              </div>
            )}
          </Panel>
        </aside>
      )}
      {closing && <CloseClassSection ref={closeRef} {...closing} />}
    </div>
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
