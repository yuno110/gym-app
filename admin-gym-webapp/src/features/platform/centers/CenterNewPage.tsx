import { zodResolver } from '@hookform/resolvers/zod'
import { useEffectEvent, useId, useLayoutEffect, useState } from 'react'
import { useForm, useWatch, type Control } from 'react-hook-form'
import { useNavigate } from 'react-router'
import type { CenterRef } from '../../../../../contracts/generated/admin/types.gen.js'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { summaryLine, type RulesForm } from '@/features/settings/rules-form'
import { NewRuleFields } from '@/features/settings/RuleFields'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { FormBody, FormColumns, FormPane } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { DetailBack } from '@/frame/DetailBack'
import { rereadQueries } from '@/lib/query'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { Notice } from '@/ui/Notice'
import { showToast } from '@/ui/show-toast'
import { useScreenTitle } from '@/ui/use-screen-title'
import { BasicFields } from './BasicFields'
import { CREATED, EMPTY_CENTER, newCenter, newCenterFacts, newCenterSchema, type BasicForm, type NewCenterForm } from './center-form'
import { CENTERS, CHECK_RECORDS } from './center-text'
import { restartFromList } from './centers-queries'

const CREATE = commandWords('생성')
/** 확정된 두 문장을 이은 것. 위쪽 안내와 실행 줄이 같은 말을 한다. */
const LOST = `${CREATE.unknown}. ${CREATE.doNotRepeat}`
const HOW_TO_CHECK = '센터 목록에 같은 이름의 센터가 생겼는지 확인해 주세요.'
const EFFECTS = {
  title: '생성하면',
  lines: [
    '만든 직후에는 회원 앱에서 검색되지 않아요. 최고 관리자 계정을 만들면 검색돼요.',
    '만든 센터는 지울 수 없어요.',
    '예약 규칙은 나중에 바꿀 수 있어요. 바꾼 규칙은 그 뒤에 개설하는 수업부터 적용돼요.',
  ],
}
/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. */
const REFUSED = {
  title: '생성하지 못했어요',
  text: '기본 정보와 예약 규칙을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
}
const DENIED = '센터를 만들지 않았어요. 센터 목록에서 다시 확인해 주세요.'

/** AW-71 센터 생성. 만들면 지울 수 없으므로, 결과를 모르면 같은 이름으로는 다시 만들지 못하게 막아 둔다. */
export function CenterNewPage() {
  const titleRef = useScreenTitle()
  const navigate = useNavigate()
  const { control, handleSubmit, setFocus } = useForm<NewCenterForm>({
    resolver: zodResolver(newCenterSchema),
    defaultValues: EMPTY_CENTER,
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as NewCenterForm
  /** 확인창에 보인 것. 보인 그대로 보낸다. */
  const [asked, setAsked] = useState<NewCenterForm | null>(null)
  const [asking, setAsking] = useState(false)

  const command = useCommand<CenterRef>(({ centerId }) => {
    // 응답이 끊겨 서버에 물어 알았어도 만든 센터의 ID가 온다.
    showToast(CREATED)
    // 뒤로 가기로 이미 보낸 입력에 돌아오지 않는다.
    leaveNow(() => void navigate(`${CENTERS}/${centerId}`, { replace: true }))
  }, form)
  const { state } = command
  const running = state.kind === 'running'
  const block = useCommandBlock({ operation: 'create_center', centerId: null, input: { name: form.name } })
  useLeaveGuard(Object.values(form).some((text) => text !== ''), running)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const onRefused = useEffectEvent(() => {
    if (handling === 'recheck-access') restartFromList(DENIED)
    // 같은 이름의 센터가 그사이 생겼는지도 다시 본다.
    else if (handling !== null) rereadQueries(null, ['staffCenters'])
  })
  useLayoutEffect(() => onRefused(), [handling])

  // 창이 열려 있으면 결과는 창 안에 있다.
  const lost = block === 'unknown' && !asking
  const [lostId, whyId] = [useId(), useId()]
  return (
    <FormPane>
      <DetailBack to={CENTERS} label="센터 목록으로" />
      <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
        센터 생성
      </h1>
      <Notice tone="surface" title="센터를 만든 뒤 최고 관리자 계정도 만들어야 회원 앱에서 검색돼요">
        <p>만든 센터를 지우는 화면은 없어요. 이름과 주소를 확인하고 만들어 주세요.</p>
      </Notice>
      {lost && (
        <Notice id={lostId} tone="warn" title={LOST} action={<ActionLink to={CENTERS}>목록에서 확인</ActionLink>}>
          <p>{HOW_TO_CHECK} 다시 만들면 센터가 둘이 되고 지울 수 없어요.</p>
        </Notice>
      )}
      <FormBody
        aria-label="센터 생성"
        busy={running}
        onSubmit={handleSubmit((values) => {
          setAsked(values)
          setAsking(true)
        })}
      >
        <ErrorSummary control={control} setFocus={setFocus} lineOf={summaryLine} />
        <FormColumns>
          {/* 두 판은 이 폼의 칸 가운데 자기 것만 읽고 쓴다. */}
          <BasicFields control={control as unknown as Control<BasicForm>} />
          <NewRuleFields control={control as unknown as Control<RulesForm>} />
        </FormColumns>
        <FormBar note={lost ? { id: whyId, text: LOST } : undefined}>
          <ActionLink to={CENTERS} tone="neutral">
            취소
          </ActionLink>
          <ActionButton
            type="submit"
            tone="primary"
            busy={block === 'running'}
            blocked={block === 'unknown'}
            aria-describedby={lost ? lostId : undefined}
          >
            {block === 'running' ? CREATE.running : CREATE.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        title="센터를 만들까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={() => asked && command.run(newCenter(asked))}
        words={CREATE}
        facts={asked ? newCenterFacts(asked) : []}
        effects={EFFECTS}
        rejected={handling === 'fix-input' ? REFUSED : undefined}
        howToCheck={HOW_TO_CHECK}
        lastResort={CHECK_RECORDS}
      />
    </FormPane>
  )
}
