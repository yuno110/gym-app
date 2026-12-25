import type { OtpStatus } from '../../../../contracts/generated/admin/types.gen.js'
import type { Candidate } from './account-form'

/** 확인을 보낸 뒤 아는 것. unknown이면 바뀌었다고도 아니라고도 말하지 않는다. */
export type Verdict = 'done' | 'pending' | 'restart' | 'unknown'

/**
 * 확인의 답을 잃었거나 거절된 뒤, 읽은 등록 상태로 이 후보가 어떻게 됐는지 정한다. 상태도 읽지 못했으면 status는 null이다.
 * 상태의 state는 가장 최근 교체의 결과라 이 후보의 것인지부터 본다. 버전이 둘 이상 올랐으면 그 뒤에 또 바뀐 것이라
 * 지금 등록된 것이 이 인증 앱인지 모른다.
 * refused는 서버가 이 확인을 STATE_CHANGED로 거절한 것이다. 완료된 후보만 아니면 이 QR로는 바꿀 수 없다.
 */
export function judge({ replacementId, version }: Candidate, status: OtpStatus | null, refused = false): Verdict {
  if (!status) return 'unknown'
  const isOurs = status.replacementId === replacementId
  if (isOurs && status.state === 'completed') return status.version === version + 1 ? 'done' : 'unknown'
  if (refused) return 'restart'
  if (!isOurs) return 'unknown'
  switch (status.state) {
    case 'pending':
      return 'pending'
    case 'cancelled':
    case 'expired':
      return 'restart'
    default:
      return 'unknown'
  }
}
