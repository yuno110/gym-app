import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import type {
  AnnouncementResult,
  BookingResult,
  ClassResult,
  ClassTypeResult,
  PassResult,
} from '../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { canWrite, useCenterScope, type CenterScope } from '@/access/scope'
import { noticeLine, suspendedNotice } from '@/access/suspended-notice'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { DateField, TimeField } from '@/forms/DateTimeField'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { FormBody, FormColumns, FormPane, Fields } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { NumberField } from '@/forms/NumberField'
import { ChecksField, ChoiceField, SelectField } from '@/forms/PickField'
import { TextField } from '@/forms/TextField'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { trimEnds } from '@/lib/text'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { BOX } from '@/ui/box-look'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { showToast } from '@/ui/show-toast'
import { useScreenTitle } from '@/ui/use-screen-title'
import {
  checkAttendance,
  closeClass,
  createType,
  DONE,
  EMPTY,
  issue,
  revoke,
  saveClass,
  saveNews,
  trySchema,
  type TryForm,
} from './try-form'

const MEMBER = 'm1'
const TYPES = [
  { id: 't1', name: '기구 필라테스' },
  { id: 't2', name: '그룹 필라테스' },
  { id: 't3', name: '요가' },
]
const ISSUE = commandWords('등록')
const REVOKE = commandWords('회수')
const SAVE = commandWords('저장')
const CREATE = commandWords('만들기', {
  running: '만드는 중',
  notDone: '만들지 않았어요.',
  unknown: '만들어졌는지 확인하지 못했어요.',
  doNotRepeat: '같은 이름으로 다시 만들지 마세요.',
  doAgain: '다시 만들어 주세요.',
})
const ONCE =
  '등록한 뒤에는 수업 종류, 홀딩 한도, 취소 가능 횟수를 고칠 수 없어요. 틀리면 회수하고 다시 등록해야 해요.'
const CHANGED = { title: '그사이 회원 상태가 바뀌었어요', text: '등록하지 않았어요. 회원 상세를 확인해 주세요.' }
const CLASS_CHANGED = { title: '그사이 수업이 바뀌었어요', text: '저장하지 않았어요. 바뀐 내용을 확인해 주세요.' }

/**
 * 변경 처리와 입력 부품의 시험용 화면. 개발 서버의 /centers/{centerId}/try에만 있고 빌드 결과에는 들어가지 않는다.
 * 수강권 등록의 시안에 다른 칸을 더하고, 작은 확인창과 확인창 없는 저장(머무는 것과 옮기는 것), 출석, 공지를 아래에 둔다.
 * 회원, 수업, 예약, 공지의 ID는 없는 것이다.
 */
export function TryPage() {
  const titleRef = useScreenTitle()
  const center = useCenterScope()!
  return (
    <FormPane>
      <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
        부품 시험
      </h1>
      <IssueForm center={center} />
      <Panel title="수강권" aria-label="수강권">
        <div className="flex gap-gym-8">
          <RevokeButton centerId={center.centerId} passId="p1" needsReason={center.byAppAdmin} />
          <RevokeButton centerId={center.centerId} passId="p2" needsReason={center.byAppAdmin} />
        </div>
      </Panel>
      <TypePanel centerId={center.centerId} />
      <SavePanel center={center} />
      <MovePanel centerId={center.centerId} />
      <AttendancePanel centerId={center.centerId} />
      <NewsPanel centerId={center.centerId} />
    </FormPane>
  )
}

/** 확인창을 거치는 입력 화면 */
function IssueForm({ center }: { center: CenterScope }) {
  const { centerId } = center
  const navigate = useNavigate()
  const { control, handleSubmit, setFocus, formState } = useForm<TryForm>({
    resolver: zodResolver(trySchema),
    defaultValues: EMPTY,
    shouldFocusError: false,
  })
  const [asking, setAsking] = useState(false)
  const form = useWatch({ control }) as TryForm
  const command = useCommand<PassResult>(() => {
    showToast(DONE.issue)
    leaveNow(() => void navigate(`/centers/${centerId}/members`))
  }, form)
  const check = useSuspendedCheck(command.state)
  useLeaveGuard(formState.isDirty, command.state.kind === 'running')
  const block = useCommandBlock({ operation: 'issue_pass', centerId, input: { centerMemberId: MEMBER } })
  const lost = block === 'unknown'
  const changed = suspendedNotice(check, ISSUE, CHANGED)
  const lostTitle = `${ISSUE.unknown}. ${ISSUE.doNotRepeat}`
  // 실행 버튼은 맨 아래라 위쪽 안내가 화면 밖일 수 있다. 버튼 옆에도 이유를 보인다.
  const why = asking ? undefined : lost ? lostTitle : check.blocks ? noticeLine(changed) : undefined

  return (
    <>
      {/* 정지됐는지 모르는 채 창을 닫았으면 여기서 다시 확인한다. */}
      {changed && !asking && (
        <CommandNotice
          id="issue-changed"
          state={{ kind: 'rejected', code: 'STATE_CHANGED' }}
          words={ISSUE}
          rejected={changed}
          howToCheck=""
        />
      )}
      {lost && !asking && (
        <Notice id="issue-lost" tone="warn" title={lostTitle}>
          <p>회원 상세에서 새 수강권이 보이는지 확인해 주세요.</p>
        </Notice>
      )}
      <FormBody aria-label="수강권 등록" busy={command.state.kind === 'running'} onSubmit={handleSubmit(() => setAsking(true))}>
        <ErrorSummary control={control} setFocus={setFocus} />
        <FormColumns>
          <Panel title="기본 정보">
            <Fields>
              <TextField control={control} name="name" label="수강권 이름" required max={100} />
              <ChoiceField
                control={control}
                name="kind"
                label="종류"
                required
                deps={['totalUses']}
                options={[
                  { id: 'count', name: '횟수제', text: '정한 횟수만큼 예약해요' },
                  { id: 'unlimited', name: '기간제', text: '기간 안에 횟수 제한 없이 예약해요' },
                ]}
              />
              <Fields pair>
                <DateField control={control} name="startsOn" label="시작일" required deps={['endsOn']} />
                <DateField control={control} name="endsOn" label="종료일" required />
              </Fields>
              <NumberField
                control={control}
                name="totalUses"
                label="전체 횟수"
                required
                unit="회"
                help="기간제는 입력하지 않아요."
                off={form.kind === 'unlimited'}
              />
            </Fields>
          </Panel>
          <Panel title="한도와 수업 종류">
            <Fields>
              <NumberField
                control={control}
                name="cancelLimit"
                label="취소 가능 횟수"
                required
                unit="회"
                none={{ name: 'noCancelLimit', label: '제한 없음' }}
              />
              <ChecksField control={control} name="classTypeIds" label="예약할 수 있는 수업 종류" required options={TYPES} />
              <SelectField control={control} name="room" label="수업 종류" required options={TYPES} />
              <TimeField control={control} name="startTime" label="시작 시각" required />
              <TextField control={control} name="memo" label="설명" required={false} max={2000} area />
            </Fields>
          </Panel>
        </FormColumns>
        <FormBar note={why ? { id: 'issue-why', text: why } : undefined}>
          <ActionLink to={`/centers/${centerId}/members`} tone="neutral">
            취소
          </ActionLink>
          <ActionButton
            type="submit"
            tone="primary"
            busy={block === 'running'}
            blocked={lost || check.blocks || !canWrite(center)}
            aria-describedby={lost ? 'issue-lost' : changed ? 'issue-changed' : undefined}
          >
            {block === 'running' ? ISSUE.running : ISSUE.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        title="수강권을 등록할까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={() => command.run(issue(centerId, MEMBER, form))}
        words={ISSUE}
        facts={[
          { name: '회원', lines: ['황보샘플', '010-0000-0112'] },
          { name: '수강권', lines: [form.name, form.kind === 'count' ? `횟수제 · 전체 ${form.totalUses}회` : '기간제'] },
          { name: '기간', lines: [`${form.startsOn} ~ ${form.endsOn}`] },
        ]}
        effects={{ title: '등록하기 전에', lines: [ONCE, '회원에게 새 수강권 등록 알림이 가요.'] }}
        rejected={changed}
        howToCheck="회원 상세에서 새 수강권이 보이는지 확인해 주세요."
      />
    </>
  )
}

/** 되돌릴 수 없는 실행. 앱 관리자는 사유를 적는다. */
function RevokeButton({ centerId, passId, needsReason }: { centerId: string; passId: string; needsReason: boolean }) {
  const [asking, setAsking] = useState(false)
  const command = useCommand<PassResult>(() => {
    setAsking(false)
    showToast(DONE.revoke)
  }, null)
  const block = useCommandBlock({ operation: 'revoke_pass', centerId, input: { passId } })
  return (
    <>
      <ActionButton blocked={block !== null} onClick={() => setAsking(true)}>{`${passId} 회수`}</ActionButton>
      <ConfirmDialog
        title="수강권을 회수할까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={(reason) => command.run(revoke(centerId, passId, reason))}
        words={REVOKE}
        needsReason={needsReason}
        danger
        facts={[{ name: '수강권', lines: [passId] }]}
        howToCheck="다시 읽어 회수됨으로 바뀌었는지 확인해 주세요."
      />
    </>
  )
}

/** 휴대폰에서도 작은 확인창. 막을 대상은 다듬은 이름이다. */
function TypePanel({ centerId }: { centerId: string }) {
  const [name, setName] = useState('')
  const [asking, setAsking] = useState(false)
  const command = useCommand<ClassTypeResult>(() => {
    setAsking(false)
    setName('')
    showToast(DONE.createType)
  }, name)
  const block = useCommandBlock({ operation: 'create_class_type', centerId, input: { name } })
  return (
    <Panel title="수업 종류">
      <div className="flex gap-gym-8">
        <input aria-label="종류 이름" value={name} onChange={(event) => setName(event.target.value)} className={BOX} />
        <ActionButton blocked={block !== null || !trimEnds(name)} onClick={() => setAsking(true)} className="self-center">
          만들기
        </ActionButton>
      </div>
      <ConfirmDialog
        small
        closeLabel="취소"
        title="이 이름으로 수업 종류를 만들까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={() => command.run(createType(centerId, name))}
        words={CREATE}
        heads={trimEnds(name) === '요가' ? ['같은 이름의 종류가 있어요.'] : undefined}
        facts={[{ name: '종류 이름', lines: [trimEnds(name)] }]}
        note="만든 뒤에는 이름을 바꾸거나 지울 수 없어요."
        howToCheck="목록을 다시 읽어 같은 이름의 종류가 늘었는지 확인해 주세요."
      />
    </Panel>
  )
}

/** 확인창 없이 바로 저장하고 그 화면에 머무는 화면. 결과는 위쪽 안내로 보인다. 폐강은 같은 수업의 다른 동작이다. */
function SavePanel({ center }: { center: CenterScope }) {
  const { centerId } = center
  const [saved, setSaved] = useState('')
  const [coach, setCoach] = useState('')
  const save = useCommand<ClassResult>((_, { stay }) => {
    stay()
    setSaved(coach)
    showToast(DONE.saveClass)
  }, coach)
  const close = useCommand<ClassResult>((_, { stay }) => {
    stay()
    showToast(DONE.closeClass)
  }, null)
  const check = useSuspendedCheck(save.state)
  const running = save.state.kind === 'running'
  useLeaveGuard(coach !== saved, running)
  const subject = { centerId, input: { classId: 'k9' } }
  const saveBlock = useCommandBlock({ operation: 'update_class', ...subject })
  const closeBlock = useCommandBlock({ operation: 'cancel_class', ...subject })
  return (
    <Panel title="수업">
      <div className="flex flex-col gap-gym-12">
        <CommandNotice
          id="save-note"
          state={saveBlock === 'unknown' ? { kind: 'unknown' } : save.state}
          words={SAVE}
          rejected={suspendedNotice(check, SAVE, CLASS_CHANGED)}
          howToCheck="수업 상세를 다시 읽어 바뀌었는지 확인해 주세요."
        />
        <div className="flex gap-gym-8">
          <input
            aria-label="강사 이름"
            value={coach}
            readOnly={running}
            onChange={(event) => setCoach(event.target.value)}
            className={BOX}
          />
          <ActionButton
            tone="primary"
            busy={saveBlock === 'running'}
            blocked={saveBlock === 'unknown' || check.blocks || !canWrite(center)}
            aria-describedby={saveBlock === 'unknown' || check.result ? 'save-note' : undefined}
            onClick={() => save.run(saveClass(centerId, 'k9', coach))}
            className="self-center"
          >
            {running ? SAVE.running : SAVE.run}
          </ActionButton>
          <ActionButton
            busy={closeBlock === 'running'}
            blocked={running || closeBlock === 'unknown' || check.blocks || !canWrite(center)}
            onClick={() => close.run(closeClass(centerId, 'k9'))}
            className="self-center"
          >
            폐강
          </ActionButton>
        </div>
      </div>
    </Panel>
  )
}

/** 확인창 없이 저장하고 다른 화면으로 옮기는 화면 */
function MovePanel({ centerId }: { centerId: string }) {
  const navigate = useNavigate()
  const [coach, setCoach] = useState('')
  const save = useCommand<ClassResult>(() => {
    showToast(DONE.saveClass)
    leaveNow(() => void navigate(`/centers/${centerId}/members`))
  }, coach)
  const block = useCommandBlock({ operation: 'update_class', centerId, input: { classId: 'k8' } })
  useLeaveGuard(coach !== '', save.state.kind === 'running')
  return (
    <Panel title="저장하고 옮기기">
      <div className="flex flex-col gap-gym-12">
        <CommandNotice
          state={save.state}
          words={SAVE}
          howToCheck="수업 상세를 다시 읽어 바뀌었는지 확인해 주세요."
        />
        <div className="flex gap-gym-8">
          <input aria-label="옮길 강사" value={coach} onChange={(event) => setCoach(event.target.value)} className={BOX} />
          <ActionButton
            tone="primary"
            busy={block === 'running'}
            blocked={block === 'unknown'}
            onClick={() => save.run(saveClass(centerId, 'k8', coach))}
            className="self-center"
          >
            저장하고 옮기기
          </ActionButton>
        </div>
      </div>
    </Panel>
  )
}

/** 확인창 없이 줄마다 바로 보낸다. 줄이 다르거나 값이 다르면 이어 눌러도 모두 나간다. */
function AttendancePanel({ centerId }: { centerId: string }) {
  return (
    <Panel title="출석">
      {['b1', 'b2', 'b3', 'b4'].map((bookingId) => (
        <AttendanceRow key={bookingId} centerId={centerId} bookingId={bookingId} />
      ))}
    </Panel>
  )
}

function AttendanceRow({ centerId, bookingId }: { centerId: string; bookingId: string }) {
  const command = useCommand<BookingResult>((_, { stay }) => stay(), null)
  const running = command.state.kind === 'running'
  return (
    <div className="flex gap-gym-8">
      <ActionButton busy={running} onClick={() => command.run(checkAttendance(centerId, bookingId, 'present'))}>
        {`${bookingId} 출석`}
      </ActionButton>
      <ActionButton busy={running} onClick={() => command.run(checkAttendance(centerId, bookingId, 'absent'))}>
        {`${bookingId} 결석`}
      </ActionButton>
    </div>
  )
}

/** 결과를 몰라도 막아 두지 않는 변경 */
function NewsPanel({ centerId }: { centerId: string }) {
  const save = useCommand<AnnouncementResult>((_, { stay }) => {
    stay()
    showToast(DONE.saveNews)
  }, null)
  return (
    <Panel title="공지">
      <ActionButton busy={save.state.kind === 'running'} onClick={() => save.run(saveNews(centerId, 'n1'))}>
        공지 저장
      </ActionButton>
      <LateButton centerId={centerId} />
      {/* 안내가 나와도 누르던 버튼이 밀려나지 않게 아래에 둔다. 거듭 누르기의 시험이 같은 자리를 누른다. */}
      <CommandNotice state={save.state} words={SAVE} howToCheck="공지를 다시 읽어 바뀌었는지 확인해 주세요." />
    </Panel>
  )
}

/** 끝난 뒤 조회를 더 기다렸다가 푸는 화면처럼 stay를 늦게 부른다. */
function LateButton({ centerId }: { centerId: string }) {
  const save = useCommand<AnnouncementResult>((_, { stay }) => void setTimeout(stay, 1_500), null)
  return (
    <ActionButton busy={save.state.kind === 'running'} onClick={() => save.run(saveNews(centerId, 'n2'))}>
      늦게 푸는 저장
    </ActionButton>
  )
}
