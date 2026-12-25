import { ActionButton } from './ActionButton'
import { Notice } from './Notice'
import { dropUnseen, useUnseenPasswords, type UnseenBy } from './unseen-password'

const TEXTS: Record<UnseenBy, (loginId: string) => string> = {
  issued: (loginId) =>
    `“${loginId}” 계정은 만들었어요. 임시 비밀번호는 다시 볼 수 없으니, 방금 만든 계정이 맞는지 확인한 뒤 비밀번호를 초기화해서 전달해 주세요.`,
  reset: (loginId) =>
    `“${loginId}” 비밀번호는 초기화했어요. 임시 비밀번호는 다시 볼 수 없으니, 한 번 더 초기화해서 전달해 주세요.`,
  reactivated: (loginId) =>
    `“${loginId}” 계정은 재활성화했어요. 임시 비밀번호는 다시 볼 수 없으니, 비밀번호를 초기화해서 전달해 주세요.`,
}

/** 임시 비밀번호가 생겼지만 보이지 못했다. 읽었다고 누를 때까지 목록 위에 남는다. */
export function UnseenPasswords({ centerId, onRead }: { centerId: string | null; onRead: () => void }) {
  return useUnseenPasswords(centerId).map(({ loginId, how }) => (
    <Notice
      key={loginId}
      tone="warn"
      title="임시 비밀번호를 보여 드리지 못했어요"
      action={
        <ActionButton
          onClick={() => {
            // 누른 버튼이 사라지므로 초점을 옮긴다.
            onRead()
            dropUnseen(centerId, loginId)
          }}
        >
          확인했어요
        </ActionButton>
      }
    >
      <p className="wrap-anywhere">{TEXTS[how](loginId)}</p>
    </Notice>
  ))
}
