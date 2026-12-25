import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { adminPassword, adminPasswordCheck } from '../../../../contracts/generated/admin/sdk.gen.js'
import { callApi } from '@/api/client'
import { errorHandling } from '@/api/errors'
import { ADMIN_REQUEST } from '@/api/send'
import { FixList } from '@/features/auth/FixList'
import { codeOf, lockOf } from '@/features/auth/lock'
import { PASSWORD_RULE, WEAK_PASSWORD } from '@/features/auth/login-form'
import { TextField } from '@/features/auth/TextField'
import { useOneAtATime } from '@/lib/use-one-at-a-time'
import { restartEntry } from '@/session/refresh'
import { Notice } from '@/ui/Notice'
import { PageDialog } from '@/ui/PageDialog'
import { showToast } from '@/ui/show-toast'
import { useCloseOnLeave, useIsHere, useProblem, useWipe, type AccountDialogProps } from './account-dialog'
import { NOW_WRONG, passwordChangeSchema, SAME_PASSWORD, toChangeRequests, type PasswordChange } from './account-form'
import { AccountHint, Footer, ProblemNotice, RunButton } from './AccountDialogParts'

const LOST = '비밀번호가 바뀌었는지 확인하지 못했어요'
const LOST_NEXT = '다음에 로그인할 때 새 비밀번호로 안 되면 지금 비밀번호로 로그인해 주세요.'

/** 서버가 거절했다. clear의 칸을 비우고, 칸에 보일 이유가 있으면 그 칸에 적는다. */
type Refusal = { clear: (keyof PasswordChange)[]; error?: { field: keyof PasswordChange; message: string } }

/**
 * AW-04 비밀번호 변경. 한 번 누르면 지금 비밀번호의 확인과 새 비밀번호 저장을 차례로 보내고, 어느 것도 저절로 다시 보내지 않는다.
 * 적은 값은 창 안의 폼에만 있고 창이 닫히면 비운다.
 */
export function PasswordDialog({ open, onClose, loginId, finalFocus }: AccountDialogProps) {
  const formId = useId()
  const { busy, run } = useOneAtATime()
  const isHere = useIsHere()
  const [lost, setLost] = useState(false)
  const { problem, lockedFor, setProblem, clearProblem } = useProblem()
  useCloseOnLeave(open, busy, onClose)

  // 다시 열면 처음부터다. 잠긴 것만 이어진다. 닫을 때 비우면 닫히는 창에 다른 모습이 스친다.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setLost(false)
      clearProblem()
    }
  }

  async function change(values: PasswordChange): Promise<Refusal | void> {
    const body = toChangeRequests(values)
    setProblem(null)
    const checked = await callApi((options) =>
      adminPasswordCheck({ ...options, headers: ADMIN_REQUEST, body: body.check }),
    )
    if (checked.kind === 'stale') return
    if (checked.kind !== 'success') {
      const lock = lockOf(checked)
      if (lock) {
        setProblem(lock)
        return { clear: ['now'] }
      }
      const code = codeOf(checked)
      if (code === 'INVALID_INPUT') return { clear: ['now'], error: { field: 'now', message: NOW_WRONG } }
      // 확인만 하는 호출이라 결과를 몰라도 바뀐 것은 없다.
      return refuse(code)
    }

    const changed = await callApi((options) => adminPassword({ ...options, headers: ADMIN_REQUEST, body: body.change }))
    if (changed.kind === 'stale') return
    if (changed.kind === 'success') {
      showToast('비밀번호를 바꿨어요. 다른 기기에서는 로그아웃돼요.')
      onClose()
      return
    }
    const code = codeOf(changed)
    switch (code) {
      case 'INVALID_INPUT':
        return { clear: ['next', 'again'], error: { field: 'next', message: WEAK_PASSWORD } }
      case 'PASSWORD_REUSED':
        return { clear: [], error: { field: 'next', message: SAME_PASSWORD } }
      case 'REAUTH_REQUIRED':
        return { clear: ['now'], error: { field: 'now', message: '아직 바꾸지 않았어요. 지금 비밀번호를 다시 입력해 주세요.' } }
      case 'STATE_CHANGED':
        return { clear: ['now'], error: { field: 'now', message: '그사이 비밀번호가 바뀌었어요. 바뀐 비밀번호를 입력해 주세요.' } }
      case 'ACCESS_DENIED':
      case 'TEMPORARILY_UNAVAILABLE':
        return refuse(code)
    }
    // 응답을 잃었거나 서버 오류다. 바뀌었다고도 아니라고도 하지 않는다. 화면이 이미 없으면 알림으로 남긴다.
    if (isHere()) setLost(true)
    else showToast(LOST_NEXT, LOST)
  }

  function refuse(code: string | null) {
    if (code && errorHandling(code) === 'recheck-access') restartEntry()
    else setProblem({ kind: 'down' })
  }

  return (
    <PageDialog
      title="비밀번호 변경"
      open={open}
      onClose={onClose}
      busy={busy}
      staysOnOutsidePress
      finalFocus={finalFocus}
      stage={lost ? 'lost' : 'form'}
      footer={
        <Footer
          busy={busy}
          onClose={onClose}
          run={
            !lost && (
              <RunButton type="submit" form={formId} busy={busy} locked={lockedFor > 0}>
                {busy ? '바꾸는 중' : '바꾸기'}
              </RunButton>
            )
          }
        />
      }
    >
      {lost ? (
        <Notice tone="warn" title={LOST}>
          <p>{LOST_NEXT}</p>
        </Notice>
      ) : (
        <>
          <ProblemNotice problem={problem} lockedFor={lockedFor} />
          <PasswordForm
            id={formId}
            open={open}
            loginId={loginId}
            busy={busy}
            onSubmit={(values) => run(() => change(values))}
            onInvalid={clearProblem}
          />
        </>
      )}
    </PageDialog>
  )
}

type FormProps = {
  id: string
  open: boolean
  loginId: string
  busy: boolean
  onSubmit: (values: PasswordChange) => Promise<Refusal | void>
  onInvalid: () => void
}

const NAMES = ['now', 'next', 'again'] as const

function PasswordForm({ id, open, loginId, busy, onSubmit, onInvalid }: FormProps) {
  const { register, handleSubmit, formState, setError, setFocus, setValue } = useForm<PasswordChange>({
    resolver: zodResolver(passwordChangeSchema),
    defaultValues: { now: '', next: '', again: '' },
    shouldFocusError: false,
  })
  const { errors, submitCount } = formState
  useWipe(open, setValue, NAMES)
  useEffect(() => setFocus('now'), [setFocus])

  const submit = handleSubmit(async (values) => {
    const refusal = await onSubmit(values)
    if (!refusal) return
    for (const name of refusal.clear) setValue(name, '')
    if (!refusal.error) return
    const { field, message } = refusal.error
    setError(field, { type: 'server', message })
    setFocus(field)
  }, onInvalid)

  const field = (name: (typeof NAMES)[number]) => ({
    id: `password-${name}`,
    type: 'password',
    showRequired: true,
    readOnly: busy,
    error: errors[name]?.message,
    announceError: errors[name]?.type === 'server',
  })
  return (
    <form id={id} noValidate onSubmit={submit} className="flex flex-col gap-gym-20">
      <FixList names={NAMES} errors={errors} submitCount={submitCount} setFocus={setFocus} />
      <AccountHint loginId={loginId} />
      <TextField
        {...register('now', { deps: ['next'] })}
        {...field('now')}
        label="지금 비밀번호"
        autoComplete="current-password"
      />
      <TextField
        {...register('next', { deps: ['again'] })}
        {...field('next')}
        label="새 비밀번호"
        autoComplete="new-password"
        help={PASSWORD_RULE}
      />
      <TextField {...register('again')} {...field('again')} label="새 비밀번호 확인" autoComplete="new-password" />
    </form>
  )
}
