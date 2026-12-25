import { ActionButton } from '@/ui/ActionButton'
import { Notice } from '@/ui/Notice'
import { dropUnseen, useUnseenPasswords } from './unseen-password'

/** 계정은 만들었지만 임시 비밀번호를 보이지 못했다. 읽었다고 누를 때까지 목록 위에 남는다. */
export function UnseenPasswords({ centerId, onRead }: { centerId: string; onRead: () => void }) {
  return useUnseenPasswords(centerId).map((loginId) => (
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
      <p className="wrap-anywhere">
        “{loginId}” 계정은 만들었어요. 임시 비밀번호는 다시 볼 수 없으니, 방금 만든 계정이 맞는지 확인한 뒤 비밀번호를
        초기화해서 전달해 주세요.
      </p>
    </Notice>
  ))
}
