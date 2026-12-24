import { useId, type RefObject } from 'react'
import { STATUS_CHIP } from '@/features/members/member-status'
import { dateOf, dayLabel, periodLabel, timeRange } from '@/lib/datetime'
import { phoneLabel } from '@/lib/phone'
import { MARK } from '@/ui/box-look'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import type { Fact } from '@/ui/FactGrid'
import { Notice } from '@/ui/Notice'
import { cancelEffects, type Review } from './cancel-review'
import { CANCEL_WORDS, type AgainWhy, type CancelBooking } from './use-cancel-booking'

/** 보내지 않고 다시 받을 때의 안내 */
const AGAIN: Record<AgainWhy, { title: string; text: string }> = {
  warning: { title: '그사이 수강권이 바뀌었어요', text: '취소하지 않았어요. 바뀐 내용을 확인하고 다시 눌러 주세요.' },
  note: { title: '그사이 수업이 끝났어요', text: '취소하지 않았어요. 사유를 적고 다시 눌러 주세요.' },
  reason: { title: '사유를 다시 적어 주세요', text: '취소하지 않았어요.' },
}

type Props = {
  dialog: CancelBooking['dialog']
  /** 누른 줄이 사라졌을 때 초점을 받을 상세의 제목 */
  titleRef: RefObject<HTMLElement | null>
}

/** AW-27 대리 취소. 명단과 회원 상세의 예약이 useCancelBooking과 함께 쓴다. */
export function CancelBookingDialog({ dialog, titleRef }: Props) {
  const { open, asked, command, rejected, suspended, byAppAdmin, close, send, confirm, retry, goesToTitle } = dialog
  const helpId = useId()
  if (!asked) return null
  const { step, review, times, confirmed, again, formNo } = asked
  const isReading = step === 'reading' || step === 'failed' || step === 'retrying'
  const unconfirmed = review?.warningRequired === true && !confirmed
  return (
    <ConfirmDialog
      title="예약 대리 취소"
      open={open}
      onClose={close}
      command={command}
      onRun={(note) => void send(note)}
      words={CANCEL_WORDS}
      reading={
        isReading
          ? {
              title: '예약을 확인하고 있어요',
              failed: step === 'reading' ? undefined : { title: '예약을 확인하지 못했어요', retrying: step === 'retrying', onRetry: retry },
            }
          : undefined
      }
      stage={`${formNo} ${again}`}
      heads={again ? [AGAIN[again]] : undefined}
      facts={review ? factsOf(review) : undefined}
      effects={review ? { title: '취소하면', lines: cancelEffects(review, { times, suspended, byAppAdmin }) } : undefined}
      needsReason={byAppAdmin || review?.noteRequired}
      staffReason={!byAppAdmin}
      blockedBy={unconfirmed ? helpId : undefined}
      rejected={rejected}
      howToCheck="예약과 명단을 확인해 보고,"
      finalFocus={() => (goesToTitle() ? titleRef.current : true)}
      danger
    >
      {review?.warningRequired && (
        <Notice tone="warn" title="횟수가 복구돼도 이 수강권은 지금 쓸 수 없어요">
          <label className="relative inline-flex min-h-gym-touch-min cursor-pointer items-center gap-gym-8 self-start font-semibold">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={command.state.kind === 'running'}
              onChange={({ target }) => confirm(target.checked)}
              className={MARK}
            />
            확인했어요
          </label>
          {unconfirmed && <p id={helpId}>“확인했어요”를 선택해야 예약을 취소할 수 있어요.</p>}
        </Notice>
      )}
    </ConfirmDialog>
  )
}

function factsOf({ member, booking }: Review): Fact[] {
  const { name, phone, status, passes } = member
  const { title, startsAt, endsAt, passId } = booking
  const facts: Fact[] = [
    { name: '회원', lines: [name, phoneLabel(phone)], chip: STATUS_CHIP[status] },
    { name: '수업', lines: [title, `${dayLabel(dateOf(startsAt))} ${timeRange(startsAt, endsAt)}`] },
  ]
  const pass = passes?.find((it) => it.passId === passId)
  if (pass) {
    const { remainingUses, totalUses } = pass
    const left = remainingUses === null || totalUses === null ? '무제한' : `${remainingUses} / ${totalUses}회 남음`
    facts.push({
      name: '수강권',
      lines: [pass.name, periodLabel(pass.startsOn, pass.endsOn), left],
      // 만료는 화면이 따지지 않는다. 지금 쓸 수 없는지는 서버의 경고가 말한다.
      chip: pass.revokedAt === null ? undefined : { tone: 'warn', label: '회수됨' },
    })
  }
  return facts
}
