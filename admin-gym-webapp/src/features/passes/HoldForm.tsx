import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useId } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { DateField } from '@/forms/DateTimeField'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { Fields, FormBody } from '@/forms/FormLayout'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { ActionButton } from '@/ui/ActionButton'
import { SectionTitle } from '@/ui/SectionTitle'
import { useOpeningPress } from '@/ui/use-opening-press'
import { EMPTY, holdSchema, holdSum, type HoldForm as Form } from './hold-form'
import type { PassTarget } from './pass-facts'
import { HOLD, type HoldPass } from './use-hold-pass'

type Props = {
  /** 지금 상세의 회원과 수강권. 다시 읽으면 남은 일수와 종료일도 새 값으로 본다. */
  target: PassTarget
  hold: HoldPass
}

/** AW-31 대신 홀딩 신청의 입력. 여는 동안만 있고, 닫으면 적던 것이 사라진다. */
export function HoldForm({ target, hold }: Props) {
  const { form: own, busy, blockedBy, onCancel } = hold
  const { control, handleSubmit, setFocus, formState } = useForm<Form>({
    resolver: zodResolver(holdSchema(target)),
    defaultValues: EMPTY,
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as Form
  useLeaveGuard(formState.isDirty, own.sending)
  useEffect(() => setFocus('startsOn'), [setFocus])
  // 여는 버튼을 두 번 누른 것이 같은 자리에 나온 신청이나 취소를 누르지 않게 한다.
  const isOpening = useOpeningPress(null)
  const [titleId, noteId] = [useId(), useId()]

  return (
    <FormBody
      ref={own.ref}
      aria-labelledby={titleId}
      busy={own.sending}
      onSubmit={(event) => {
        event.preventDefault()
        if (!isOpening()) void handleSubmit(own.ask)(event)
      }}
    >
      <SectionTitle inner id={titleId} className="text-gym-label-14 font-bold">
        회원이 요청한 홀딩 기간
      </SectionTitle>
      <ErrorSummary control={control} setFocus={setFocus} />
      <Fields pair>
        <DateField control={control} name="startsOn" label="시작일" required deps={['requestedEnd']} />
        <DateField control={control} name="requestedEnd" label="종료일" required />
      </Fields>
      <p role="status" className="text-gym-label-14 text-gym-muted">
        {holdSum(target.pass, form)}
      </p>
      <FormBar inPanel note={own.note ? { id: noteId, text: own.note } : undefined}>
        <ActionButton tone="neutral" onClick={() => !isOpening() && onCancel()}>
          취소
        </ActionButton>
        <ActionButton
          type="submit"
          tone="primary"
          busy={busy}
          blocked={blockedBy !== undefined}
          aria-describedby={own.note ? noteId : blockedBy}
        >
          {busy ? HOLD.running : HOLD.run}
        </ActionButton>
      </FormBar>
    </FormBody>
  )
}
