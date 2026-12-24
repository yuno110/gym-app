import type { Pass } from '@/lib/pass-status'
import { Chip } from '@/ui/Chip'
import { Panel } from '@/ui/Panel'
import { holdLine } from './pass-facts'
import { Line, Lines, Nothing } from './PassLines'

/** 수강권 상세의 홀딩. 서버가 준 순서와 상태 그대로다. 신청은 5-2에서 붙인다. */
export function HoldList({ pass }: { pass: Pick<Pass, 'holds' | 'holdDaysLeft' | 'holdsLeft'> }) {
  const left = [
    ['남은 일수', `${pass.holdDaysLeft}일`],
    ['남은 횟수', `${pass.holdsLeft}회`],
  ] as const
  return (
    <Panel title="홀딩" aria-label="홀딩">
      <dl className="mb-gym-12 flex flex-wrap gap-x-gym-20 gap-y-gym-4">
        {left.map(([name, value]) => (
          <div key={name}>
            <dt className="inline text-gym-muted">{name}</dt> <dd className="inline font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {pass.holds.length === 0 ? (
        <Nothing>홀딩한 기록이 없어요.</Nothing>
      ) : (
        <Lines>
          {pass.holds.map((hold) => {
            const { period, status, note } = holdLine(hold)
            return (
              <Line key={hold.holdId} side={<Chip tone={hold.status === 'ongoing' ? 'accent' : 'plain'}>{status}</Chip>} sub={note}>
                <span className="whitespace-nowrap">{period}</span>
              </Line>
            )
          })}
        </Lines>
      )}
    </Panel>
  )
}
