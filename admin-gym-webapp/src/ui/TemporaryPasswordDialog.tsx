import { useEffect, useEffectEvent, useId, useRef, useState, type ComponentProps } from 'react'
import { flushSync } from 'react-dom'
import { useSecretGuard } from '@/forms/use-leave-guard'
import { copyText } from '@/lib/copy-text'
import { cn } from '@/lib/utils'
import { useSession } from '@/session/session'
import { ActionButton } from './ActionButton'
import { MARK } from './box-look'
import { Bullet, BulletList } from './BulletList'
import { PAGE_DIALOG_BUTTON } from './dialog-look'
import { Notice } from './Notice'
import { PageDialog } from './PageDialog'

/**
 * 방금 만든 임시 비밀번호. 화면의 useState에만 두고 창을 닫으면 null로 비운다. 알림, 캐시, 저장소, 주소에 넣지 않는다.
 * null로 비울 때 password도 빈 글자로 바꾼다. 앞서 그린 화면의 함수들이 이 묶음을 붙들고 있어 null만으로는 메모리에 남는다.
 */
export type IssuedPassword = { loginId: string; password: string }

type Props = {
  /** 없으면 닫혀 있다. */
  issued: IssuedPassword | null
  /** 옮겨 적었다고 체크하고 닫았다. 여기서 issued를 비운다. */
  onClose: () => void
  /** 옮겨 적었다고 체크하기 전에 창이 말없이 사라진다. 여기서 issued를 비우고, 다시 볼 수 없게 됐다고 알릴 것을 적는다. */
  onLost: () => void
  finalFocus?: ComponentProps<typeof PageDialog>['finalFocus']
}

const RULES = [
  '본인이 맞는지 확인한 뒤 직접 전달해 주세요. 자동으로 보내지 않아요.',
  '만든 때부터 24시간 동안 한 번만 로그인할 수 있어요.',
  '로그인하면 바로 새 비밀번호를 정해야 해요.',
]

/**
 * 임시 비밀번호를 한 번만 보이는 창. 계정을 만들거나 비밀번호를 초기화한 모든 화면이 쓴다.
 * 옮겨 적었다고 체크하고 아래의 닫기를 눌러야만 닫힌다. 체크하기 전에 화면을 나가려 하면 묻는다.
 */
export function TemporaryPasswordDialog({ issued, onClose, onLost, finalFocus }: Props) {
  const [acked, setAcked] = useState(false)
  /** 복사한 결과. 어느 비밀번호의 것인지 함께 적어, 늦게 온 답이 다음 창에 나오지 않게 한다. */
  const [copied, setCopied] = useState<{ of: IssuedPassword; ok: boolean } | null>(null)
  if (!issued && (acked || copied)) {
    setAcked(false)
    setCopied(null)
  }
  const open = issued !== null
  useSecretGuard(open && !acked)
  const drop = useEffectEvent(() => (acked ? onClose() : onLost()))
  useEffect(() => {
    if (!open) return
    // 다른 사이트로 갔다 뒤로 오면 브라우저가 화면을 그대로 되살린다. 멈추기 전에 지워야 하므로 미루지 않고 그린다.
    const onHide = () => flushSync(drop)
    addEventListener('pagehide', onHide)
    return () => {
      removeEventListener('pagehide', onHide)
      // 조회가 거절돼 권한을 다시 확인하느라 화면이 내려갔다. 사용자가 나가기를 고른 때는 확인하는 중이 아니다.
      if (useSession.getState().view.phase === 'checking') drop()
    }
  }, [open])

  const value = useRef<HTMLSpanElement>(null)
  const check = useRef<HTMLInputElement>(null)
  const whyId = useId()
  const result = copied && copied.of === issued ? copied : null

  async function copy(of: IssuedPassword) {
    const ok = await copyText(of.password, value.current)
    // 창이 이미 닫혔으면 비밀번호를 다시 들고 있지 않는다.
    if (value.current) setCopied({ of, ok })
  }

  return (
    <PageDialog
      title="임시 비밀번호를 전달해 주세요"
      open={open}
      onClose={onClose}
      onStay={() => check.current?.focus()}
      staysOnOutsidePress
      finalFocus={finalFocus}
      footer={
        <div className="flex w-full flex-wrap items-center gap-x-gym-12 gap-y-gym-8 sm:flex-row-reverse sm:flex-nowrap">
          <ActionButton
            tone="primary"
            blocked={!acked}
            aria-describedby={acked ? undefined : whyId}
            onClick={onClose}
            className={cn(PAGE_DIALOG_BUTTON, 'max-sm:basis-full')}
          >
            닫기
          </ActionButton>
          {!acked && (
            <p id={whyId} className="min-w-0 flex-1 text-gym-label-14 text-gym-muted">
              옮겨 적은 뒤 위 칸을 체크하면 닫을 수 있어요.
            </p>
          )}
        </div>
      }
    >
      {issued && (
        <>
          <Notice tone="warn" title="이 창을 닫으면 다시 볼 수 없어요">
            <p>잃어버리면 비밀번호를 초기화해서 새로 만들어야 해요.</p>
          </Notice>
          <dl className="grid gap-gym-16 rounded-gym-16 bg-gym-fill px-gym-20 py-gym-16 font-bold [&_dt]:text-gym-label-14 [&_dt]:font-normal [&_dt]:text-gym-muted">
            <div>
              <dt>아이디</dt>
              <dd className="wrap-anywhere">{issued.loginId}</dd>
            </div>
            <div>
              <dt>임시 비밀번호</dt>
              <dd className="flex items-center justify-between gap-gym-12">
                {/* 줄이 바뀌는 곳에 붙임표나 빈칸이 있는 것처럼 보이지 않게 글자마다 끊는다. 브라우저의 번역에도 넘기지 않는다.
                    본문 글꼴은 I와 l이 같은 막대라 옮겨 적다 틀리므로 글꼴을 따로 쓴다. */}
                <span ref={value} translate="no" className="min-w-0 font-gym-secret text-gym-title-26 break-all select-all">
                  <Secret issued={issued} />
                </span>
                <ActionButton aria-label="임시 비밀번호 복사" onClick={() => void copy(issued)} className="shrink-0">
                  복사
                </ActionButton>
              </dd>
            </div>
          </dl>
          {result && (
            <p
              role={result.ok ? 'status' : 'alert'}
              className={cn('text-gym-label-14 font-semibold', !result.ok && 'text-gym-warn')}
            >
              {result.ok ? '복사했어요' : '복사하지 못했어요. 직접 옮겨 적어 주세요.'}
            </p>
          )}
          <BulletList>
            {RULES.map((rule) => (
              <Bullet key={rule}>{rule}</Bullet>
            ))}
          </BulletList>
          <label className="relative flex min-h-gym-touch-min cursor-pointer items-center gap-gym-8 self-start text-gym-label-14">
            <input
              ref={check}
              type="checkbox"
              checked={acked}
              onChange={(event) => setAcked(event.target.checked)}
              className={MARK}
            />
            본인에게 전달할 수 있게 옮겨 적었어요
          </label>
        </>
      )}
    </PageDialog>
  )
}

/** 비밀번호의 글자는 여기에서만 꺼낸다. 창을 그린 부품들이 글자가 든 내용을 들고 있지 않게 한다. */
function Secret({ issued }: { issued: IssuedPassword }) {
  return issued.password
}
