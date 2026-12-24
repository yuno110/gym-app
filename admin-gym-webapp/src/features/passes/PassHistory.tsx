import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import type { Pass } from '@/lib/pass-status'
import { Paged } from '@/ui/Paged'
import { Panel } from '@/ui/Panel'
import { bookingLine, entryLine } from './pass-facts'
import { Line, Lines, Nothing } from './PassLines'

const PAGE_SIZE = 50

/** 수강권 상세의 사용 이력. 서버가 최근 것부터 준다. 수업이 없는 이력은 종류만 보인다. */
export function PassHistory({ pass: { passId, kind, history } }: { pass: Pick<Pass, 'passId' | 'kind' | 'history'> }) {
  return (
    <Panel title="사용 이력" aria-label="사용 이력">
      {history.length === 0 ? (
        <Nothing>
          {kind === 'unlimited' ? '기간제는 횟수를 차감하지 않아 이력이 없어요.' : '사용한 기록이 없어요.'}
        </Nothing>
      ) : (
        <Paged items={history} size={PAGE_SIZE} resetKey={passId} moreLabel={(count) => `${count}건 더 보기`}>
          {(shown) => (
            <Lines>
              {shown.map((entry, at) => {
                const { kind, lesson, at: when, delta } = entryLine(entry)
                return (
                  <Line key={at} sub={when} side={<span className="font-bold whitespace-nowrap">{delta}</span>}>
                    <strong className="font-bold">{kind}</strong>
                    {lesson && (
                      <>
                        {` · ${lesson.title} `}
                        <span className="whitespace-nowrap">{lesson.when}</span>
                      </>
                    )}
                  </Line>
                )
              })}
            </Lines>
          )}
        </Paged>
      )}
    </Panel>
  )
}

/** 이 수강권의 예약. 회원 상세의 예약 가운데 수강권이 같은 것이고 지난 것도 모두 보인다. */
export function PassBookings({ passId, bookings }: { passId: string; bookings: CenterMember['bookings'] }) {
  const own = bookings.filter((booking) => booking.passId === passId)
  return (
    <Panel title="이 수강권의 예약" aria-label="이 수강권의 예약">
      {own.length === 0 ? (
        <Nothing>예약한 기록이 없어요.</Nothing>
      ) : (
        <Lines>
          {own.map((booking, at) => {
            // 예약의 ID는 예약 관리 권한이 있을 때만 와서 쓰지 못한다.
            const { title, when, status } = bookingLine(booking)
            return (
              <Line key={at} sub={when} side={<span className="whitespace-nowrap">{status}</span>}>
                <strong className="font-bold">{title}</strong>
              </Line>
            )
          })}
        </Lines>
      )}
    </Panel>
  )
}
