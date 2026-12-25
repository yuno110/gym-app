import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import {
  adminMe,
  adminOtpReplace,
  adminOtpReplaceCancel,
  adminOtpReplaceConfirm,
  adminOtpStatus,
} from '../../../../contracts/generated/admin/sdk.gen.js'
import { callApi } from '@/api/client'
import { isAccessDenied } from '@/api/errors'
import { ADMIN_REQUEST } from '@/api/send'
import { FixList } from '@/features/auth/FixList'
import { codeOf, lockOf } from '@/features/auth/lock'
import { codeSchema } from '@/features/auth/login-form'
import { TextField } from '@/features/auth/TextField'
import { useOneAtATime } from '@/lib/use-one-at-a-time'
import { restartEntry } from '@/session/refresh'
import { useSession } from '@/session/session'
import { Bullet, BulletList } from '@/ui/BulletList'
import { Notice } from '@/ui/Notice'
import { PageDialog } from '@/ui/PageDialog'
import { showToast } from '@/ui/show-toast'
import { useCloseOnLeave, useIsHere, useProblem, useWipe, type AccountDialogProps } from './account-dialog'
import { NOW_WRONG, nowSchema, toConfirmRequest, type Candidate } from './account-form'
import { AccountHint, Footer, ProblemNotice, RunButton } from './AccountDialogParts'
import { judge } from './otp-replace-state'

/** 방금 받은 등록 QR. 이 창의 상태에만 두고, QR 단계를 벗어나면 qrPng를 빈 글자로 바꾼다. */
type Qr = { png: string }

type Step =
  | { name: 'check' }
  | { name: 'qr'; candidate: Candidate; qr: Qr }
  | { name: 'code'; candidate: Candidate }
  /** 바뀌었는지 모르거나 아직이다. times는 다시 확인한 횟수로, 같은 답이어도 다시 읽히게 한다. */
  | { name: 'unknown' | 'pending'; candidate: Candidate; times: number }
  | { name: 'restart' | 'done' }

const NOTICES = {
  restart: [
    '이 QR로는 바꿀 수 없어요',
    '시간이 지났거나 등록 상태가 바뀌었어요. 지금 비밀번호부터 다시 시작해 주세요.',
  ],
  pending: [
    '아직 바뀌지 않았어요',
    '이전 인증 앱을 그대로 쓰고 있어요. 등록 상태를 다시 확인하거나 닫고 처음부터 다시 해 주세요.',
  ],
  unknown: [
    '인증 앱이 바뀌었는지 확인하지 못했어요',
    '번호를 다시 보내지 말고 등록 상태를 확인해 주세요. 로그인할 수 없으면 서버에서 인증 앱 등록을 초기화해야 해요.',
  ],
} as const

/**
 * AW-04 OTP 다시 등록. 앱 관리자만 쓴다. 지금 비밀번호 → QR → 새 번호 → 완료 차례다.
 * 어떤 호출도 저절로 다시 보내지 않는다. 확인의 결과를 모르면 등록 상태를 한 번 읽고, 그 뒤로는 누를 때만 읽는다.
 */
export function OtpReplaceDialog({ open, onClose, loginId, finalFocus }: AccountDialogProps) {
  const formId = useId()
  const tellId = useId()
  const { busy, run } = useOneAtATime()
  const isHere = useIsHere()
  const [step, setStep] = useState<Step>({ name: 'check' })
  const { problem, lockedFor, setProblem, clearProblem } = useProblem()
  const sessionNo = useSession((state) => state.sessionNo)

  // 창이 닫히거나 다음 단계로 가면 비운다. 앞서 그린 화면의 함수들이 붙들고 있어도 QR은 남지 않는다.
  const qr = open && step.name === 'qr' ? step.qr : null
  useEffect(() => {
    if (!qr) return
    return () => {
      qr.png = ''
    }
  }, [qr])

  // 다시 열면 처음부터다. 잠긴 것만 이어진다. 닫을 때 비우면 닫히는 창에 다른 모습이 스친다.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setStep({ name: 'check' })
      clearProblem()
    }
  }

  useCloseOnLeave(open, busy, close)

  /** 끝나지 않은 후보가 있으면 취소를 한 번 보내고 닫는다. 실패해도 되풀이하지 않는다. 후보는 5분 뒤 저절로 무효가 된다. */
  function close() {
    onClose()
    if (!('candidate' in step) || useSession.getState().sessionNo !== sessionNo) return
    // 아직 확인을 보내지 않았거나 틀린 번호로 거절됐다. 새 휴대폰에 등록을 남긴 채 다 된 줄 알지 않게 한다.
    if (step.name === 'qr' || step.name === 'code') void cancelAndTell(step.candidate)
    else void cancel(step.candidate)
  }

  /** 지금 비밀번호가 맞으면 QR을 받는다. 되지 않으면 칸에 보일 이유를 준다. 어느 때나 비밀번호는 다시 받는다. */
  async function begin(password: string): Promise<string | void> {
    setProblem(null)
    const reply = await callApi((options) =>
      adminOtpReplace({ ...options, headers: ADMIN_REQUEST, body: { password } }),
    )
    if (reply.kind === 'stale') return
    if (reply.kind === 'success') {
      const { replacementId, version, qrPng } = reply.data
      const candidate = { replacementId, version }
      if (isHere()) setStep({ name: 'qr', candidate, qr: { png: qrPng } })
      else void cancel(candidate)
      return
    }
    if (codeOf(reply) === 'INVALID_INPUT') return NOW_WRONG
    if (isAccessDenied(reply) && !(await isStillAppAdmin())) return
    setProblem(lockOf(reply) ?? { kind: codeOf(reply) === 'STATE_CHANGED' ? 'changed' : 'down' })
  }

  async function confirm(candidate: Candidate, code: string): Promise<string | void> {
    const reply = await callApi((options) =>
      adminOtpReplaceConfirm({ ...options, headers: ADMIN_REQUEST, body: toConfirmRequest(candidate, code) }),
    )
    if (reply.kind === 'stale') return
    if (reply.kind === 'success' && reply.data.state === 'completed') return finish('done')
    if (codeOf(reply) === 'INVALID_INPUT') return '번호가 맞지 않아요. 인증 앱의 새 번호를 입력해 주세요.'
    const lock = lockOf(reply)
    if (lock) {
      // 잠기면 서버가 후보를 버린다. 쓰던 인증 앱은 그대로이고 지금 비밀번호부터 다시 한다.
      setProblem(lock)
      return setStep({ name: 'check' })
    }
    if (isAccessDenied(reply)) {
      if (await isStillAppAdmin()) setStep({ name: 'restart' })
      return
    }
    await settle(candidate, codeOf(reply) === 'STATE_CHANGED')
  }

  /** 등록 상태를 한 번 읽어 이 후보가 어떻게 됐는지 보인다. */
  async function settle(candidate: Candidate, refused = false) {
    const reply = await callApi((options) => adminOtpStatus(options))
    if (reply.kind === 'stale') return
    if (isAccessDenied(reply) && !(await isStillAppAdmin())) return
    const name = judge(candidate, reply.kind === 'success' ? reply.data : null, refused)
    if (name === 'done' || name === 'restart') return finish(name)
    if (!isHere()) return tellLate('unknown')
    setStep((before) => ({ name, candidate, times: 'times' in before ? before.times + 1 : 0 }))
  }

  function finish(name: 'done' | 'restart') {
    if (isHere()) setStep({ name })
    else tellLate(name)
  }

  // 단추를 누르는 사이 같은 단추가 폼을 내는 것으로 바뀌면 빈 폼이 함께 나간다. 누르는 것과 내는 것의 key를 다르게 준다.
  function runButton() {
    switch (step.name) {
      case 'check':
        return (
          <RunButton key="submit" type="submit" form={formId} busy={busy} locked={lockedFor > 0}>
            {busy ? '확인하는 중' : '다음'}
          </RunButton>
        )
      case 'qr':
        return (
          <RunButton key="press" onClick={() => setStep({ name: 'code', candidate: step.candidate })}>
            번호 입력하기
          </RunButton>
        )
      case 'code':
        return (
          <RunButton key="submit" type="submit" form={formId} busy={busy}>
            {busy ? '확인하는 중' : '확인'}
          </RunButton>
        )
      case 'unknown':
      case 'pending':
        return (
          <RunButton key="press" busy={busy} onClick={() => run(() => settle(step.candidate))}>
            {busy ? '확인하는 중' : '등록 상태 다시 확인'}
          </RunButton>
        )
      case 'restart':
        return (
          <RunButton key="press" onClick={() => setStep({ name: 'check' })}>
            처음부터 다시 하기
          </RunButton>
        )
      case 'done':
        return undefined
    }
  }

  return (
    <PageDialog
      title="OTP 다시 등록"
      open={open}
      onClose={close}
      busy={busy}
      staysOnOutsidePress
      finalFocus={finalFocus}
      stage={step.name}
      describedBy={step.name === 'qr' || step.name === 'done' ? tellId : undefined}
      footer={<Footer busy={busy} onClose={close} run={runButton()} />}
    >
      {step.name === 'check' && (
        <>
          <p>지금 비밀번호로 본인인지 먼저 확인해요. 이전 휴대폰의 번호는 필요하지 않아요.</p>
          <ProblemNotice problem={problem} lockedFor={lockedFor} />
          <NowForm
            id={formId}
            open={open}
            loginId={loginId}
            busy={busy}
            onSubmit={(now) => run(() => begin(now))}
            onInvalid={clearProblem}
          />
        </>
      )}
      {step.name === 'qr' && (
        <div id={tellId} className="flex flex-col gap-gym-16">
          <p>새 휴대폰의 인증 앱으로 QR을 스캔해 주세요. 5분 동안 쓸 수 있어요.</p>
          <div className="mx-auto grid size-50 shrink-0 place-items-center overflow-hidden rounded-gym-16 border-gym-control border-gym-line bg-gym-surface">
            {qr && <QrImage qr={qr} />}
          </div>
          <p className="text-gym-muted">
            컴퓨터나 다른 기기에서 관리자 웹을 열고 이 휴대폰의 인증 앱으로 QR을 스캔해 주세요.
          </p>
          <BulletList>
            <Bullet>새 번호를 확인할 때까지 이전 인증 앱을 그대로 쓸 수 있어요.</Bullet>
            <Bullet>다 끝날 때까지 이전 인증 앱의 등록을 지우지 마세요.</Bullet>
          </BulletList>
        </div>
      )}
      {step.name === 'code' && (
        <>
          <p>새 번호가 맞을 때만 인증 앱이 바뀌어요.</p>
          <CodeForm id={formId} open={open} busy={busy} onSubmit={(code) => run(() => confirm(step.candidate, code))} />
        </>
      )}
      {(step.name === 'unknown' || step.name === 'pending' || step.name === 'restart') && (
        <Notice key={'times' in step ? step.times : undefined} tone="warn" title={NOTICES[step.name][0]}>
          <p>{NOTICES[step.name][1]}</p>
        </Notice>
      )}
      {step.name === 'done' && (
        <div id={tellId} className="flex flex-col gap-gym-16">
          <p role="status">새 인증 앱으로 바꿨어요.</p>
          <BulletList>
            <Bullet>이전 휴대폰의 번호는 이제 쓸 수 없어요.</Bullet>
            <Bullet>다른 기기의 로그인은 모두 끝났어요.</Bullet>
          </BulletList>
        </div>
      )}
    </PageDialog>
  )
}

/** 확인의 답이 화면이 사라진 뒤에 왔다. 창 대신 알림으로 남긴다. */
function tellLate(name: 'done' | 'restart' | 'unknown') {
  if (name === 'done') showToast('이전 휴대폰의 번호는 이제 쓸 수 없어요.', '새 인증 앱으로 바꿨어요.')
  else showToast(NOTICES[name][1], NOTICES[name][0])
}

/** 이 후보만 취소한다. 늦게 닿아도 그 뒤에 새로 시작한 후보는 그대로다. 화면이 닫혀도 끝까지 보낸다. */
function cancel({ replacementId }: Candidate) {
  return callApi((options) =>
    adminOtpReplaceCancel({ ...options, keepalive: true, headers: ADMIN_REQUEST, body: { replacementId } }),
  )
}

/** 취소하고, 등록이 시작할 때 그대로면 그렇다고 알린다. 취소되지 않았으면 다른 창이 그사이 바꿨을 수 있어 등록 상태를 한 번 읽는다. */
async function cancelAndTell(candidate: Candidate) {
  const canceled = await cancel(candidate)
  const reply = canceled.kind === 'success' ? canceled : await callApi((options) => adminOtpStatus(options))
  if (reply.kind !== 'success' || reply.data.version !== candidate.version) return
  showToast('이전 인증 앱의 번호를 그대로 써 주세요.', '인증 앱을 바꾸지 않았어요')
}

/** 거절된 뒤 본인을 다시 읽는다. 앱 관리자가 아니거나 읽지 못했으면 갈래부터 다시 하고 false다. */
async function isStillAppAdmin(): Promise<boolean> {
  const me = await callApi((options) => adminMe(options))
  if (me.kind === 'success' && me.data.isAppAdmin) return true
  if (me.kind !== 'stale') restartEntry()
  return false
}

/** QR의 글자는 여기에서만 꺼낸다. 창을 그린 부품들이 그것이 든 내용을 들고 있지 않게 한다. */
function QrImage({ qr }: { qr: Qr }) {
  return <img src={`data:image/png;base64,${qr.png}`} alt="새 등록 QR" className="size-full object-contain" />
}

type NowFormProps = {
  id: string
  open: boolean
  loginId: string
  busy: boolean
  /** 칸에 보일 이유가 있으면 준다. */
  onSubmit: (now: string) => Promise<string | void>
  onInvalid: () => void
}

function NowForm({ id, open, loginId, busy, onSubmit, onInvalid }: NowFormProps) {
  const { register, handleSubmit, formState, setError, setFocus, setValue } = useForm({
    resolver: zodResolver(nowSchema),
    defaultValues: { now: '' },
    shouldFocusError: false,
  })
  const { errors, submitCount } = formState
  useWipe(open, setValue, ['now'])
  useEffect(() => setFocus('now'), [setFocus])

  const submit = handleSubmit(async ({ now }) => {
    const message = await onSubmit(now)
    setValue('now', '')
    if (!message) return
    setError('now', { type: 'server', message })
    setFocus('now')
  }, onInvalid)

  return (
    <form id={id} noValidate onSubmit={submit} className="flex flex-col gap-gym-20">
      <FixList names={['now']} errors={errors} submitCount={submitCount} setFocus={setFocus} />
      <AccountHint loginId={loginId} />
      <TextField
        {...register('now')}
        id="otp-now"
        label="지금 비밀번호"
        type="password"
        autoComplete="current-password"
        showRequired
        readOnly={busy}
        error={errors.now?.message}
        announceError={errors.now?.type === 'server'}
      />
    </form>
  )
}

function CodeForm({ id, open, busy, onSubmit }: Pick<NowFormProps, 'id' | 'open' | 'busy' | 'onSubmit'>) {
  const { register, handleSubmit, formState, setError, setFocus, setValue } = useForm({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: '' },
    shouldFocusError: false,
  })
  const { errors, submitCount } = formState
  useWipe(open, setValue, ['code'])
  useEffect(() => setFocus('code'), [setFocus])

  const submit = handleSubmit(async ({ code }) => {
    const message = await onSubmit(code)
    if (!message) return
    setValue('code', '')
    setError('code', { type: 'server', message })
    setFocus('code')
  })

  return (
    <form id={id} noValidate onSubmit={submit} className="flex flex-col gap-gym-20">
      <FixList names={['code']} errors={errors} submitCount={submitCount} setFocus={setFocus} />
      <TextField
        {...register('code')}
        id="otp-new-code"
        label="새 인증 앱 번호"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        showRequired
        readOnly={busy}
        error={errors.code?.message}
        announceError={errors.code?.type === 'server'}
        help="새 인증 앱에 보이는 숫자 6자리를 입력해 주세요."
      />
    </form>
  )
}
