import { FileText } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useCenterScope } from '@/access/scope'
import { useTemplates } from '@/api/shared-queries'
import { lengthLabel } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { PAGE_DIALOG_BUTTON } from '@/ui/dialog-look'
import { PageDialog } from '@/ui/PageDialog'
import { StateBlock } from '@/ui/StateBlock'
import type { Template } from './class-form'

type Props = {
  open: boolean
  onClose: () => void
  /** 템플릿의 값으로 바뀔 입력이 있는지. 줄을 누를 때 묻는다. */
  hasInput: () => boolean
  /** 이 템플릿으로 채운다. 창도 닫는다. */
  onPick: (template: Template) => void
  /** 창을 닫은 뒤 초점을 둘 버튼 */
  opener: RefObject<HTMLButtonElement | null>
}

/** 템플릿 고르기 창(AW-21). 열 때마다 목록을 새로 읽는다. 한 줄을 누르면 바로 채우고, 이미 적은 값이 있을 때만 바꿀지 묻는다. */
export function TemplatePicker({ open, onClose, hasInput, onPick, opener }: Props) {
  const { centerId } = useCenterScope()!
  const { data: templates, isError, isFetching, refetch } = useTemplates(open)
  /** 바꿀지 묻고 있는 템플릿 */
  const [asked, setAsked] = useState<Template | null>(null)
  /** 묻다가 돌아왔을 때 초점을 받을 줄 */
  const [last, setLast] = useState<Template | null>(null)
  if (!open && (asked || last)) {
    setAsked(null)
    setLast(null)
  }

  function press(template: Template) {
    if (!hasInput()) return onPick(template)
    setAsked(template)
    setLast(template)
  }
  const goBack = () => setAsked(null)

  const failed = isError && !isFetching
  const list = failed || isFetching ? undefined : templates
  const stage = asked ? 'ask' : failed ? 'error' : list ? 'list' : 'loading'
  const warningId = useId()
  return (
    <PageDialog
      title={asked ? '입력한 내용을 바꿀까요?' : '템플릿 불러오기'}
      open={open}
      onClose={({ byX }) => (asked && !byX ? goBack() : onClose())}
      finalFocus={opener}
      stage={stage}
      footer={
        asked ? (
          <>
            <ActionButton
              key="back"
              tone="neutral"
              autoFocus
              aria-describedby={warningId}
              onClick={goBack}
              className={PAGE_DIALOG_BUTTON}
            >
              돌아가기
            </ActionButton>
            <ActionButton
              key="load"
              tone="primary"
              aria-describedby={warningId}
              onClick={() => onPick(asked)}
              className={PAGE_DIALOG_BUTTON}
            >
              불러오기
            </ActionButton>
          </>
        ) : (
          <>
            {/* 화면 전체를 쓸 때는 위쪽에 닫기가 있다. */}
            <ActionButton key="close" tone="neutral" onClick={onClose} className={cn(PAGE_DIALOG_BUTTON, 'max-sm:hidden')}>
              닫기
            </ActionButton>
            <ActionLink key="manage" to={`/centers/${centerId}/class-templates`} className={PAGE_DIALOG_BUTTON}>
              템플릿 관리
            </ActionLink>
          </>
        )
      }
    >
      {asked ? (
        <div id={warningId} className="flex flex-col gap-gym-16">
          <p>
            지금 입력한 종류, 제목, 설명, 강사, 정원, 대기 정원, 노출 여부가 템플릿의 값으로 바뀌어요. 종료 시각도 다시 계산해요.
          </p>
          <p>시작 날짜와 시각은 그대로 둬요.</p>
        </div>
      ) : failed ? (
        <StateBlock inPanel kind="error" title="템플릿을 불러오지 못했어요" onRetry={() => void refetch({ cancelRefetch: false })} />
      ) : !list ? (
        <StateBlock inPanel kind="loading" title="템플릿을 불러오고 있어요" />
      ) : list.length === 0 ? (
        <StateBlock
          inPanel
          kind="empty"
          icon={FileText}
          title="등록한 템플릿이 없어요"
          lines={['템플릿 관리에서 먼저 등록해 주세요.']}
        />
      ) : (
        <Rows templates={list} focusOn={last?.classTemplateId} onPress={press} />
      )}
    </PageDialog>
  )
}

type RowsProps = { templates: Template[]; focusOn?: string; onPress: (template: Template) => void }

/** 템플릿마다 한 줄. 나오면 첫 줄이, 묻다가 돌아왔으면 눌렀던 줄이 초점을 받는다. */
function Rows({ templates, focusOn, onPress }: RowsProps) {
  const first = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => first.current?.focus(), [])
  const focused = templates.find(({ classTemplateId }) => classTemplateId === focusOn) ?? templates[0]
  return (
    <ul className="grid gap-gym-8">
      {templates.map((template) => (
        <li key={template.classTemplateId}>
          <button
            ref={template === focused ? first : undefined}
            type="button"
            onClick={() => onPress(template)}
            className="flex min-h-gym-touch-min w-full flex-col rounded-gym-16 border-gym-control border-gym-disabled bg-gym-surface px-gym-16 py-gym-12 text-left active:bg-gym-accent-soft"
          >
            <span className="font-semibold wrap-anywhere">{template.name}</span>
            <span className="text-gym-small-13 wrap-anywhere text-gym-muted">
              {template.title} · <span className="whitespace-nowrap">{lengthLabel(template.durationMinutes)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
