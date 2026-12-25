import { FileText, Plus, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { canWrite, useCenterScope } from '@/access/scope'
import { useTemplates } from '@/api/shared-queries'
import { lengthLabel } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { Chip } from '@/ui/Chip'
import { FullPane } from '@/ui/FullPane'
import { IconButton } from '@/ui/IconButton'
import { ManageLink } from '@/ui/ManageLink'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import type { Template } from './template-form'

/** AW-28 수업 템플릿 목록. 등록과 수정, 그 템플릿을 채운 수업 개설로 간다. 삭제는 수정 화면에 있다. */
export function TemplatesPage() {
  const center = useCenterScope()!
  const classNew = `/centers/${center.centerId}/classes/new`
  const base = `/centers/${center.centerId}/class-templates`
  const titleRef = useScreenTitle()
  const { data: templates, isError, isFetching, refetch } = useTemplates()

  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  const failed = isError && !isFetching
  return (
    <FullPane>
      <div className="flex min-h-gym-touch-min items-center justify-between gap-gym-12">
        <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
          수업 템플릿
        </h1>
        <div className="flex gap-gym-8">
          <IconButton tone="surface" icon={RotateCw} label="수업 템플릿 다시 읽기" onClick={reload} />
          <ManageLink to={`${base}/new`} tone="primary">
            <Plus aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20" />
            템플릿 등록
          </ManageLink>
        </div>
      </div>
      {templates && failed && <StateBlock kind="stale" onRetry={retry} />}
      {!templates && (
        <Plate>
          {failed ? (
            <StateBlock kind="error" title="수업 템플릿을 불러오지 못했어요" onRetry={retry} />
          ) : (
            <StateBlock kind="loading" title="수업 템플릿을 불러오고 있어요" />
          )}
        </Plate>
      )}
      {templates && isFetching && (
        <p role="status" className="sr-only">
          수업 템플릿을 불러오고 있어요
        </p>
      )}
      {templates?.length === 0 && (
        <Plate>
          <StateBlock
            kind="empty"
            icon={FileText}
            title="등록한 템플릿이 없어요"
            lines={['자주 여는 수업을 등록해 두면 개설할 때 불러올 수 있어요.']}
            action={canWrite(center) && <ManageLink to={`${base}/new`}>템플릿 등록</ManageLink>}
          />
        </Plate>
      )}
      {templates && templates.length > 0 && <TemplateTable templates={templates} base={base} classNew={classNew} dim={isFetching} />}
    </FullPane>
  )
}

/** 600px부터의 흰 판. 휴대폰에서는 안의 것이 스스로 흰 판이나 카드가 된다. */
export function Plate({ children }: { children: ReactNode }) {
  return <div className="sm:rounded-gym-20 sm:bg-gym-surface sm:px-gym-24 sm:pt-gym-20 sm:pb-gym-24 lg:max-xl:px-gym-20">{children}</div>
}

const HEAD = 'pt-gym-4 pr-gym-12 pb-gym-12 text-left text-gym-label-14 font-normal whitespace-nowrap text-gym-muted'
const CELL = 'sm:border-t sm:border-gym-line sm:py-gym-12 sm:pr-gym-12 sm:align-middle'
const SMALL = 'max-sm:text-gym-small-13 max-sm:text-gym-muted'
const SUB = 'block text-gym-small-13 text-gym-muted'

type TableProps = { templates: Template[]; base: string; /** 수업 개설의 주소 */ classNew: string; dim: boolean }

/** PC와 태블릿은 표, 휴대폰은 템플릿마다 카드다. 다시 읽는 동안에는 흐리게 두고 누르지 못하게 한다. */
function TemplateTable({ templates, base, classNew, dim }: TableProps) {
  return (
    <div inert={dim} className={cn(dim && 'opacity-50')}>
      <Plate>
        <table className="w-full border-collapse max-sm:grid">
          <caption className="sr-only">수업 템플릿 목록</caption>
          <thead className="max-sm:hidden">
            <tr>
              {['템플릿', '종류·강사', '소요 시간', '정원'].map((name) => (
                <th key={name} scope="col" className={HEAD}>
                  {name}
                </th>
              ))}
              <th scope="col">
                <span className="sr-only">할 일</span>
              </th>
            </tr>
          </thead>
          <tbody className="max-sm:grid max-sm:gap-gym-8">
            {templates.map((template) => (
              <TemplateRow
                key={template.classTemplateId}
                template={template}
                editTo={`${base}/${template.classTemplateId}/edit`}
                openTo={`${classNew}?template=${template.classTemplateId}`}
              />
            ))}
          </tbody>
        </table>
      </Plate>
    </div>
  )
}

function TemplateRow({ template, editTo, openTo }: { template: Template; editTo: string; openTo: string }) {
  const { name, title, classTypeName, instructorName, durationMinutes, capacity, waitCapacity, isVisible } = template
  return (
    <tr className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-gym-12 max-sm:gap-y-gym-4 max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:p-gym-16">
      <th scope="row" className={cn(CELL, 'text-left font-normal max-sm:[grid-area:1/1]')}>
        <span className="flex flex-wrap items-center gap-x-gym-8 gap-y-gym-4">
          <span className="min-w-0 text-gym-body-16 font-bold wrap-anywhere">{name}</span>
          {!isVisible && <Chip tone="line">미노출</Chip>}
        </span>
        <span className="block text-gym-body-15 wrap-anywhere sm:text-gym-small-13 sm:text-gym-muted">{title}</span>
      </th>
      <td className={cn(CELL, SMALL, 'sm:min-w-26 max-sm:[grid-area:2/1]')}>
        <span className="block wrap-anywhere">{classTypeName}</span>
        <span className={cn(SUB, 'wrap-anywhere')}>{instructorName === null ? '강사 미입력' : `${instructorName} 강사`}</span>
      </td>
      <td className={cn(CELL, 'whitespace-nowrap max-sm:text-right max-sm:font-bold max-sm:[grid-area:1/2]')}>
        {lengthLabel(durationMinutes)}
      </td>
      <td className={cn(CELL, SMALL, 'whitespace-nowrap max-sm:text-right max-sm:[grid-area:2/2]')}>
        <span className="block">
          <span className="sm:hidden">정원 </span>
          {people(capacity)}
        </span>
        <span className={SUB}>대기 {waitCapacity === null ? '센터 설정' : people(waitCapacity)}</span>
      </td>
      <td className="max-sm:col-span-full max-sm:mt-gym-8 sm:border-t sm:border-gym-line sm:py-gym-12">
        {/* 표가 좁으면 두 버튼을 위아래로 둔다. 나란히 두면 600px에서 화면 밖으로 넘친다. */}
        <div className="flex justify-end gap-gym-8 sm:max-[768px]:flex-col sm:max-[768px]:items-end">
          <ManageLink to={openTo} aria-label={`${name}, 이 템플릿으로 개설`} className="max-sm:flex-1">
            이 템플릿으로 개설
          </ManageLink>
          <ManageLink to={editTo} tone="neutral" aria-label={`${name} 수정`}>
            수정
          </ManageLink>
        </div>
      </td>
    </tr>
  )
}

const people = (count: number) => `${count.toLocaleString('ko-KR')}명`
