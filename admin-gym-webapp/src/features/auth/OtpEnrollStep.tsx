import { ActionButton } from '@/ui/ActionButton'
import { Notice } from '@/ui/Notice'
import { Spinner } from '@/ui/Spinner'
import { LoginCard, LostPhoneHelp } from './LoginCard'
import type { Qr } from './use-login'

const FAILED_ID = 'login-qr-failed'

type Props = { qr: Qr; onAgain: () => void; onNext: () => void }

/** 앱 관리자의 첫 등록. QR을 받기 전에는 번호를 확인할 수 없어 다음 단계를 막는다. */
export function OtpEnrollStep({ qr, onAgain, onNext }: Props) {
  const loading = qr.state === 'loading'
  const receivingAgain = loading && qr.again
  return (
    <LoginCard title="인증 앱 등록" lead="인증 앱으로 QR을 스캔해 등록해 주세요." help={<LostPhoneHelp />}>
      <div className="flex flex-col gap-gym-16">
        {qr.state === 'failed' && (
          <Notice id={FAILED_ID} tone="warn" title="잠시 문제가 생겼어요">
            <p>잠시 뒤 다시 시도해 주세요.</p>
          </Notice>
        )}
        {qr.state !== 'failed' && (
          <div className="mx-auto grid size-50 place-items-center overflow-hidden rounded-gym-16 border-gym-control border-gym-line bg-gym-surface text-gym-muted">
            {qr.state === 'ready' ? (
              <img src={`data:image/png;base64,${qr.png}`} alt="등록 QR" className="size-full object-contain" />
            ) : (
              <p role="status">
                <Spinner />
                <span className="sr-only">{receivingAgain ? 'QR 다시 받는 중' : '확인하는 중'}</span>
              </p>
            )}
          </div>
        )}
        <p className="text-gym-muted">
          컴퓨터나 다른 기기에서 관리자 웹을 열고 이 휴대폰의 인증 앱으로 QR을 스캔해 주세요.
        </p>
        <p className="text-gym-label-14 text-gym-muted">
          5분 안에 번호까지 확인해 주세요. QR을 다시 받으면 앞의 QR은 쓸 수 없고 시간은 늘지 않아요.
        </p>
        <ActionButton busy={receivingAgain} blocked={loading} onClick={onAgain} className="w-full">
          {receivingAgain ? 'QR 다시 받는 중' : 'QR 다시 받기'}
        </ActionButton>
        <ActionButton
          tone="primary"
          large
          blocked={qr.state !== 'ready'}
          aria-describedby={qr.state === 'failed' ? FAILED_ID : undefined}
          onClick={onNext}
          className="w-full"
        >
          번호 입력하기
        </ActionButton>
      </div>
    </LoginCard>
  )
}
