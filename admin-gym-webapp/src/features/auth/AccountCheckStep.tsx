import { ActionButton } from '@/ui/ActionButton'
import { LoginCard } from './LoginCard'

/** 로그인은 됐는데 본인이나 소속을 확인하지 못했다. 확인만 다시 한다. */
export function AccountCheckStep({ busy, onRetry }: { busy: boolean; onRetry: () => void }) {
  return (
    <LoginCard title="계정 확인" lead="로그인한 계정을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.">
      <ActionButton tone="primary" large busy={busy} onClick={onRetry} className="w-full">
        {busy ? '확인하는 중' : '다시 시도'}
      </ActionButton>
    </LoginCard>
  )
}
