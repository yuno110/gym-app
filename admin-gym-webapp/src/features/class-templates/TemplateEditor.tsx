import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useState, type RefObject } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import type { ClassTemplateResult, ClassTemplates } from '../../../../contracts/generated/admin/types.gen.js'
import { canWrite, useCenterScope } from '@/access/scope'
import { noticeLine } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { useClassTypes } from '@/api/shared-queries'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { typeChoice } from '@/features/classes/class-form'
import { CapacityFields, NOT_LISTED, TextFields, TypeField, VisibilityField } from '@/features/classes/ClassFields'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { Fields, FormBody, FormColumns } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { NumberField } from '@/forms/NumberField'
import { keepRefusedInput } from '@/forms/refused-input'
import { TextField } from '@/forms/TextField'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { dropCenterQueries } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { CommandNotice } from '@/ui/CommandNotice'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { showToast } from '@/ui/show-toast'
import { DeleteTemplate, type DeleteStop } from './DeleteTemplate'
import {
  createTemplate,
  editTypeChoice,
  hasSameName,
  HOURS,
  isChanged,
  MINUTES,
  NAME,
  REGISTERED,
  SAVED,
  templateForm,
  templateSchema,
  templateScreen,
  updateTemplate,
  type Template,
  type TemplateForm,
} from './template-form'
import { useTemplateCheck, type Reread } from './use-template-check'

const REGISTER = commandWords('등록')
const SAVE = commandWords('저장')
const HOW_TO_CHECK = {
  register: '템플릿 목록에 같은 이름의 템플릿이 늘었는지 확인해 주세요.',
  save: '템플릿 목록에서 바꾼 값이 보이는지 확인해 주세요.',
}
/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. */
const REFUSED = '소요 시간, 정원, 글자 수를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.'
const CHECK_TYPE = '수업 종류를 확인해 주세요.'

type Props = {
  /** 고칠 템플릿. 등록이면 비운다. */
  template?: Template
  /** 권한을 다시 확인하기 전에 적던 것 */
  restored?: TemplateForm
  /** 같은 이름을 알릴 목록. 읽지 못했으면 비어 있다. */
  templates?: ClassTemplates
  reread: Reread
  titleRef: RefObject<HTMLHeadingElement | null>
}

/** 템플릿의 칸과 저장. 확인창 없이 저장하고, 끝나면 목록으로 간다. */
export function TemplateEditor({ template, restored, templates, reread, titleRef }: Props) {
  const center = useCenterScope()!
  const { centerId } = center
  const list = `/centers/${centerId}/class-templates`
  const navigate = useNavigate()
  const ownId = template?.classTemplateId
  const words = template ? SAVE : REGISTER

  const [saved] = useState(() => templateForm(template))
  const { control, handleSubmit, setFocus, setValue } = useForm<TemplateForm>({
    resolver: zodResolver(templateSchema),
    defaultValues: restored ?? saved,
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as TemplateForm
  const changed = isChanged(form, saved)

  // 뒤로 가기로 이미 저장한 입력이나 지운 템플릿에 돌아오지 않는다.
  const toList = () => leaveNow(() => void navigate(list, { replace: true }))
  const command = useCommand<ClassTemplateResult>(() => {
    showToast(template ? SAVED : REGISTERED)
    toList()
  }, form)
  const { state } = command
  const running = state.kind === 'running'
  const block = useCommandBlock(
    ownId === undefined
      ? { operation: 'create_class_template', centerId, input: { name: form.name } }
      : { operation: 'update_class_template', centerId, input: { classTemplateId: ownId } },
  )
  const check = useTemplateCheck(state, reread, words, { classTemplateId: ownId })
  /** 삭제가 거절된 까닭이 저장도 막는다. */
  const [deleteStop, setDeleteStop] = useState<DeleteStop>()
  // 지워진 템플릿은 저장할 수 없어 지킬 입력도 없다.
  useLeaveGuard(changed && !check.gone && !deleteStop?.gone, running)

  const types = useClassTypes()
  const picked = form.classTypeId
  const known = template && { id: template.classTypeId, name: template.classTypeName }
  const choice = known ? editTypeChoice(types, picked, known) : typeChoice(types, picked, [])
  const isFixed = known !== undefined && choice.kind === 'pick' && choice.off
  // 거절된 뒤 다시 읽은 목록에 없는 종류는 고르지 않은 것으로, 종류를 바꿀 수 없게 됐으면 지금 종류로 되돌린다.
  const isGone = types.isSuccess && !types.isFetching && picked !== '' && !types.data.some((it) => it.classTypeId === picked)
  const settledType = isFixed ? known.id : isGone ? '' : picked
  useEffect(() => {
    if (settledType !== picked) setValue('classTypeId', settledType)
  }, [settledType, picked, setValue])

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  /** 적던 것을 맡기고 권한을 다시 확인한다. 권한이 그대로면 이 화면으로 돌아와 알린다. */
  function recheckAccess(notice: string) {
    const screen = templateScreen(ownId)
    keepRefusedInput(centerId, screen, form)
    dropCenterQueries()
    restartEntry({ path: screen, need: 'class_manage', notice })
  }
  const onDenied = useEffectEvent(() => {
    // 서버는 쓸 수 없는 종류도 같은 코드로 답한다.
    const why = !template || picked !== template.classTypeId ? CHECK_TYPE : '내용을 확인하고 다시 저장해 주세요.'
    recheckAccess(`템플릿을 ${words.notDone} ${why}`)
  })
  useLayoutEffect(() => {
    if (handling === 'recheck-access') onDenied()
  }, [handling])

  const writable = canWrite(center)
  const lost = block === 'unknown'
  const problem =
    handling === 'fix-input'
      ? { title: template ? '저장하지 못했어요' : '등록하지 못했어요', text: REFUSED }
      : check.notice && (check.gone ? { ...check.notice, button: { label: '목록으로', onPress: toList } } : check.notice)
  /** 하지 않은 것이 분명하다. 까닭을 따로 말할 것이 없으면(problem이 없음) 일시 장애로 알린다. */
  const failed = !lost && (state.kind === 'busy' || (handling !== null && handling !== 'recheck-access'))
  const [problemId, lostId, whyId] = [useId(), useId(), useId()]
  const how = HOW_TO_CHECK[template ? 'save' : 'register']

  /** 실행 줄에 보일 까닭. 위쪽 안내는 버튼까지 내려오면 보이지 않는다. 정지 센터의 안내는 늘 보인다. */
  function whyNot(): { text: string; reading?: boolean } | undefined {
    if (!writable || running) return undefined
    if (lost) return { text: `${words.unknown}. ${words.doNotRepeat}` }
    if (check.gone || check.blocks) return { text: noticeLine(problem)! }
    if (deleteStop) return { text: deleteStop.why }
    if (choice.kind === 'loading') return { text: '수업 종류를 읽고 있어요.', reading: true }
    if (choice.kind !== 'pick') return { text: '수업 종류를 골라야 등록할 수 있어요.' }
    if (template && !changed) return { text: '바꾼 내용이 없어요.' }
    if (!failed) return undefined
    // 다시 누를 수 있으므로 줄을 붙이지 않는다(reading).
    return { text: problem ? noticeLine(problem)! : `잠시 문제가 생겼어요. ${words.notDone} 잠시 뒤 다시 시도해 주세요.`, reading: true }
  }
  const why = whyNot()
  /** 저장이 거절된 까닭이 삭제도 막는다. */
  const saveStopped = check.gone || check.blocks
  const stopId = saveStopped ? problemId : deleteStop?.id
  const busy = running || block === 'running'

  return (
    <>
      {failed && (
        <CommandNotice
          id={problemId}
          state={problem ? { kind: 'rejected', code: 'STATE_CHANGED' } : { kind: 'busy' }}
          words={words}
          rejected={problem}
          howToCheck=""
        />
      )}
      {lost && (
        <Notice id={lostId} tone="warn" title={words.unknown} action={<ActionLink to={list}>목록에서 확인</ActionLink>}>
          <p>
            {words.doNotRepeat} {how} 계속 확인되지 않으면 운영자에게 문의해 주세요.
          </p>
        </Notice>
      )}
      <FormBody
        aria-label={template ? '템플릿 수정' : '템플릿 등록'}
        busy={running}
        onSubmit={(event) =>
          void handleSubmit(
            (values) =>
              command.run(ownId === undefined ? createTemplate(centerId, values) : updateTemplate(centerId, ownId, values)),
            // 틀린 칸이 있으면 앞의 거절 안내를 거두고 고칠 곳만 보인다.
            command.reset,
          )(event)
        }
      >
        <ErrorSummary control={control} setFocus={setFocus} />
        <FormColumns>
          <Panel title="기본 정보">
            <Fields>
              <TextField
                control={control}
                name="name"
                required
                {...NAME}
                // 막힌 이름은 방금 보낸 것이 목록에 나타난 것일 수 있다. 그대로 저장할 수 있다고 하지 않는다.
                help={
                  templates && (template || !block) && hasSameName(templates, form.name, ownId)
                    ? '같은 이름의 템플릿이 있어요. 그대로 저장할 수도 있어요.'
                    : undefined
                }
              />
              <TypeField
                control={control}
                choice={choice}
                offHelp={types.data && NOT_LISTED}
                makeType={<ActionLink to={`/centers/${centerId}/class-types`}>수업 종류 만들기</ActionLink>}
                onRetry={() => {
                  // 누른 버튼이 사라지므로 초점을 제목에 둔다.
                  titleRef.current?.focus()
                  void types.refetch({ cancelRefetch: false })
                }}
              />
              <TextFields control={control} instructorHelp="비워도 돼요. 수업을 개설할 때 채울 수 있어요." />
            </Fields>
          </Panel>
          <Panel title="시간과 인원, 노출">
            <Fields>
              <Fields pair>
                <NumberField control={control} name="hours" required unit="시간" {...HOURS} />
                <NumberField control={control} name="minutes" unit="분" deps={['hours']} {...MINUTES} />
              </Fields>
              <CapacityFields control={control} />
              <VisibilityField control={control} />
            </Fields>
          </Panel>
        </FormColumns>
        <p className="text-gym-label-14 text-gym-muted">템플릿을 고치거나 지워도 이미 개설한 수업은 바뀌지 않아요.</p>
        {template && (
          <DeleteTemplate
            template={template}
            blocked={busy || saveStopped}
            blockedBy={saveStopped ? problemId : undefined}
            reread={reread}
            onLeave={toList}
            onDenied={recheckAccess}
            onStop={setDeleteStop}
          />
        )}
        <FormBar note={why && { id: whyId, ...why }}>
          <ActionLink to={list} tone="neutral">
            취소
          </ActionLink>
          <ActionButton
            type="submit"
            tone="primary"
            busy={busy}
            blocked={!writable || lost || stopId !== undefined || choice.kind !== 'pick' || (template !== undefined && !changed)}
            aria-describedby={!writable ? SUSPENDED_NOTE_ID : lost ? lostId : (stopId ?? (why && whyId))}
          >
            {busy ? words.running : words.run}
          </ActionButton>
        </FormBar>
      </FormBody>
    </>
  )
}
