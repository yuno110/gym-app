import { FileText } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { useCenterScope } from '@/access/scope'
import { useCommandBlock } from '@/command/use-command'
import { FormPane } from '@/forms/FormLayout'
import { DetailBack } from '@/frame/DetailBack'
import { ActionLink } from '@/ui/ActionLink'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import type { Template } from './template-form'
import { TemplateEditor } from './TemplateEditor'
import { Plate } from './TemplatesPage'
import { useTemplates } from './templates-queries'

/** AW-29 수업 템플릿 등록과 수정. 주소에 템플릿의 ID가 있으면 수정이다. */
export function TemplateFormPage() {
  const { classTemplateId } = useParams()
  const { centerId } = useCenterScope()!
  // 다른 템플릿이나 센터로 바로 옮기면 처음부터 시작한다.
  return classTemplateId === undefined ? (
    <NewTemplate key={centerId} />
  ) : (
    <EditTemplate key={`${centerId}/${classTemplateId}`} classTemplateId={classTemplateId} />
  )
}

/** 목록은 같은 이름을 알리는 데만 쓴다. 읽지 못해도 등록할 수 있다. */
function NewTemplate() {
  const titleRef = useScreenTitle()
  const { data, refetch } = useTemplates()
  return (
    <Screen title="템플릿 등록" titleRef={titleRef}>
      <TemplateEditor templates={data} reread={refetch} titleRef={titleRef} />
    </Screen>
  )
}

/**
 * 화면을 열고 새로 읽은 목록에서 찾은 값으로만 칸을 채운다. 앞서 읽어 둔 값을 고쳐 보내면 그사이 바뀐 것을 되돌린다.
 * 처리 중에 나갔다가 다시 열었으면 앞의 저장이나 삭제가 끝난 뒤에 읽은 값이다. 한 번 채운 뒤에는 바꾸지 않는다.
 */
function EditTemplate({ classTemplateId }: { classTemplateId: string }) {
  const { centerId } = useCenterScope()!
  const titleRef = useScreenTitle()
  const { data, isSuccess, isFetchedAfterMount, isFetching, refetch } = useTemplates()
  const input = { classTemplateId }
  const isSaving = useCommandBlock({ operation: 'update_class_template', centerId, input }) === 'running'
  const isDeleting = useCommandBlock({ operation: 'delete_class_template', centerId, input }) === 'running'
  const settled = isFetchedAfterMount && !isFetching && !isSaving && !isDeleting
  const found = settled && isSuccess ? data.find((it) => it.classTemplateId === classTemplateId) : undefined
  const [template, setTemplate] = useState<Template>()
  if (!template && found) setTemplate(found)

  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    void refetch({ cancelRefetch: false })
  }

  return (
    <Screen title="템플릿 수정" titleRef={titleRef}>
      {template ? (
        <TemplateEditor template={template} templates={data} reread={refetch} titleRef={titleRef} />
      ) : (
        <Plate>
          {isSaving || isDeleting ? (
            <StateBlock kind="loading" title={isSaving ? '앞서 누른 저장을 처리하고 있어요' : '앞서 누른 삭제를 처리하고 있어요'} />
          ) : !settled ? (
            <StateBlock kind="loading" title="템플릿을 불러오고 있어요" />
          ) : isSuccess ? (
            <StateBlock
              kind="empty"
              icon={FileText}
              title="이미 지워진 템플릿이에요"
              action={<ActionLink to={`/centers/${centerId}/class-templates`}>템플릿 목록으로</ActionLink>}
            />
          ) : (
            <StateBlock kind="error" title="템플릿을 읽을 수 없어 수정할 수 없어요" onRetry={retry} />
          )}
        </Plate>
      )}
    </Screen>
  )
}

type ScreenProps = { title: string; titleRef: ReturnType<typeof useScreenTitle>; children: ReactNode }

function Screen({ title, titleRef, children }: ScreenProps) {
  const { centerId } = useCenterScope()!
  return (
    <FormPane>
      <DetailBack to={`/centers/${centerId}/class-templates`} label="템플릿 목록으로" />
      <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
        {title}
      </h1>
      {children}
    </FormPane>
  )
}
