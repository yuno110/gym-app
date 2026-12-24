import { periodLabel } from '@/lib/datetime'
import { passMark, type Pass } from '@/lib/pass-status'
import { Chip } from '@/ui/Chip'
import { Panel } from '@/ui/Panel'

/** 회원 상세의 수강권 구역. 수강권 조회 권한이 있어 passes가 온 때만 그린다. */
export function PassList({ passes, today }: { passes: Pass[]; today: string }) {
  return (
    <Panel title="수강권">
      {passes.length === 0 ? (
        <p className="text-gym-muted max-sm:pt-gym-8 sm:py-gym-12">등록된 수강권이 없어요.</p>
      ) : (
        <ul className="mt-gym-12 grid gap-gym-12 sm:grid-cols-[repeat(auto-fit,minmax(--spacing(65),1fr))]">
          {passes.map((pass) => (
            <PassCard key={pass.passId} pass={pass} today={today} />
          ))}
        </ul>
      )}
    </Panel>
  )
}

function PassCard({ pass, today }: { pass: Pass; today: string }) {
  const { name, kind, startsOn, endsOn, remainingUses, totalUses } = pass
  const mark = passMark(pass, today)
  return (
    <li className="flex min-w-0 flex-col gap-gym-12 rounded-gym-16 border border-gym-line p-gym-16">
      <div className="flex min-h-6 items-center justify-between gap-gym-8">
        <p className="min-w-0 text-gym-body-16 font-bold">{name}</p>
        {mark && <Chip tone={mark === '회수됨' ? 'warn' : 'plain'}>{mark}</Chip>}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-gym-8 gap-y-gym-12">
        <div className="text-gym-small-13 text-gym-muted">
          <p>{kind === 'count' ? '횟수제' : '기간제'}</p>
          <p className="whitespace-nowrap">{periodLabel(startsOn, endsOn)}</p>
        </div>
        <p className="ml-auto leading-7 font-semibold whitespace-nowrap">
          {remainingUses === null || totalUses === null ? (
            '무제한'
          ) : (
            <>
              <strong className="text-gym-heading-20 font-extrabold">{remainingUses}</strong> / {totalUses}회 남음
            </>
          )}
        </p>
      </div>
    </li>
  )
}
