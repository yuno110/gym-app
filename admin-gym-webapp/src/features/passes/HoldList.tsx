import type { ReactNode } from 'react'
import type { Pass } from '@/lib/pass-status'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { Chip } from '@/ui/Chip'
import { Panel } from '@/ui/Panel'
import { holdLine } from './pass-facts'
import { Line, Lines, Nothing } from './PassLines'
import { HOLD, type HoldPass } from './use-hold-pass'

type Props = {
  pass: Pick<Pass, 'holds' | 'holdDaysLeft' | 'holdsLeft'>
  hold: HoldPass
  /** 신청의 입력. 열려 있는 동안만 준다. 넓으면 내역 옆에, 좁으면 아래에 있다. */
  form?: ReactNode
}

/** 수강권 상세의 홀딩. 내역은 서버가 준 순서와 상태 그대로다. */
export function HoldList({ pass, hold, form }: Props) {
  const { canHold, openerId, busy, blockedBy, why, onOpen } = hold
  const left = [
    ['남은 일수', `${pass.holdDaysLeft}일`],
    ['남은 횟수', `${pass.holdsLeft}회`],
  ] as const
  return (
    <Panel
      title="홀딩"
      aria-label="홀딩"
      aside={
        canHold &&
        !form && (
          <ActionButton id={openerId} busy={busy} blocked={blockedBy !== undefined} aria-describedby={blockedBy} onClick={onOpen}>
            {busy ? HOLD.running : '대신 홀딩 신청'}
          </ActionButton>
        )
      }
    >
      {why && (
        <p id={why.id} className="mb-gym-12 text-gym-label-14 text-gym-muted">
          {why.text}
        </p>
      )}
      <dl className="mb-gym-12 flex flex-wrap gap-x-gym-20 gap-y-gym-4">
        {left.map(([name, value]) => (
          <div key={name}>
            <dt className="inline text-gym-muted">{name}</dt> <dd className="inline font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className={cn('grid gap-gym-20', form && 'lg:grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] lg:gap-gym-32')}>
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
        {form}
      </div>
    </Panel>
  )
}
