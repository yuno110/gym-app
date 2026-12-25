import { useEffectEvent, useId, useLayoutEffect, useState } from 'react'
import type { ClassTemplateResult } from '../../../../contracts/generated/admin/types.gen.js'
import { canWrite, useCenterScope } from '@/access/scope'
import { noticeLine } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { ActionButton } from '@/ui/ActionButton'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { showToast } from '@/ui/show-toast'
import { DELETED, deleteTemplate, type Template } from './template-form'
import { useTemplateCheck, type Reread } from './use-template-check'

const REMOVE = commandWords('삭제')
const HOW_TO_CHECK = '템플릿 목록에서 사라졌는지 확인해 주세요.'
/** 권한은 그대로인데 거절됐다. */
const DENIED = '템플릿을 삭제하지 않았어요. 지금 내용을 확인해 주세요.'

/** 삭제가 거절된 까닭을 아직 모르거나 이미 지워졌다. 저장도 막는다. */
export type DeleteStop = {
  /** 까닭을 보이는 안내의 id */
  id: string
  /** 저장 버튼 곁에 보일 한 줄 */
  why: string
  gone: boolean
}

type Props = {
  template: Template
  /** 저장을 처리하고 있거나, 저장이 거절된 까닭이 이 템플릿을 지우는 것도 막는다. */
  blocked: boolean
  /** 막은 까닭이 있는 곳의 id */
  blockedBy?: string
  reread: Reread
  /** 지웠거나 이미 지워졌다. 목록으로 간다. */
  onLeave: () => void
  /** 권한으로 거절됐다. 권한을 다시 확인하고 돌아와 알릴 말을 준다. */
  onDenied: (notice: string) => void
  /** 저장도 막을 까닭이 생기거나 풀렸다. 그리는 동안 바뀌지 않는 함수를 준다. */
  onStop: (stop: DeleteStop | undefined) => void
}

/** 템플릿 삭제. 저장과 떨어뜨려 두고 확인창을 거친다. 600px부터는 실행 줄 아래, 휴대폰에서는 폼의 맨 끝이다. */
export function DeleteTemplate({ template, blocked, blockedBy, reread, onLeave, onDenied, onStop }: Props) {
  const center = useCenterScope()!
  const { centerId } = center
  const { classTemplateId, name, title } = template
  const [asking, setAsking] = useState(false)
  const command = useCommand<ClassTemplateResult>(() => {
    showToast(DELETED)
    onLeave()
  }, null)
  const { state } = command
  const block = useCommandBlock({ operation: 'delete_class_template', centerId, input: { classTemplateId } })
  const check = useTemplateCheck(state, reread, REMOVE, { classTemplateId, noInput: true })

  const denied = state.kind === 'rejected' && errorHandling(state.code) === 'recheck-access'
  const recheck = useEffectEvent(() => onDenied(DENIED))
  useLayoutEffect(() => {
    if (denied) recheck()
  }, [denied])

  const writable = canWrite(center)
  const lost = block === 'unknown' && !asking
  const [noteId, problemId] = [useId(), useId()]
  const { gone } = check
  const why = gone || check.blocks ? noticeLine(check.notice) : undefined
  useLayoutEffect(() => onStop(why === undefined ? undefined : { id: problemId, why, gone }), [why, gone, problemId, onStop])
  return (
    <div className="flex flex-col gap-gym-12 border-t border-gym-fill-pressed pt-gym-20 max-sm:mt-gym-12 sm:order-1 sm:mt-gym-12">
      {/* 정지됐는지 모르는 채 창을 닫았으면 여기서 다시 확인한다. */}
      {check.notice && !asking && (
        <CommandNotice
          id={problemId}
          state={{ kind: 'rejected', code: 'STATE_CHANGED' }}
          words={REMOVE}
          rejected={check.notice && (gone ? { ...check.notice, button: { label: '목록으로', onPress: onLeave } } : check.notice)}
          howToCheck=""
        />
      )}
      <div className="flex items-center justify-between gap-gym-12">
        <p id={noteId} className="text-gym-label-14 text-gym-muted">
          {lost ? `${REMOVE.unknown}. ${REMOVE.doNotRepeat} ${HOW_TO_CHECK}` : '삭제하면 되돌릴 수 없어요.'}
        </p>
        <ActionButton
          tone="danger"
          blocked={!writable || blocked || lost || why !== undefined}
          aria-describedby={!writable ? SUSPENDED_NOTE_ID : (blockedBy ?? (why === undefined ? noteId : problemId))}
          onClick={() => setAsking(true)}
          className="shrink-0"
        >
          템플릿 삭제
        </ActionButton>
      </div>
      <ConfirmDialog
        title="템플릿을 삭제할까요?"
        open={asking}
        onClose={() => {
          setAsking(false)
          if (gone) onLeave()
        }}
        command={command}
        onRun={() => command.run(deleteTemplate(centerId, template))}
        words={REMOVE}
        facts={[
          { name: '템플릿', lines: [name] },
          { name: '수업 제목', lines: [title] },
        ]}
        effects={{
          title: '삭제하면',
          lines: [
            '목록에서 사라지고 되돌릴 수 없어요. 다시 쓰려면 새로 등록해야 해요.',
            '이 템플릿으로 이미 개설한 수업은 그대로 있어요.',
            '회원에게는 아무 알림도 가지 않아요.',
          ],
        }}
        rejected={check.notice}
        howToCheck={HOW_TO_CHECK}
        danger
      />
    </div>
  )
}
