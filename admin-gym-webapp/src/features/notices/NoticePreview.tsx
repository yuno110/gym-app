import { useId, useState } from 'react'
import { trimEnds } from '@/lib/text'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { Chip } from '@/ui/Chip'
import { Panel } from '@/ui/Panel'
import { SectionTitle } from '@/ui/SectionTitle'
import { isPinned, type NoticeForm } from './notice-form'

type Props = {
  form: NoticeForm
  /** 게시 날짜: 2027-01-10 */
  day: string
}

/** 회원 앱의 목록 한 줄과 상세처럼 보인다. 휴대폰에서는 눌러서 편다. */
export function NoticePreview({ form, day }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const title = trimEnds(form.title) ? form.title : undefined
  const body = trimEnds(form.body) ? form.body : undefined
  const meta = (
    <p className="mt-gym-4 flex min-h-6 items-center gap-gym-8">
      {isPinned(form) && <Chip tone="accent">고정</Chip>}
      <span className="text-gym-small-13 text-gym-muted">{day}</span>
    </p>
  )
  const label = open ? '접기' : '펼치기'
  return (
    <Panel
      title="미리 보기"
      aria-label="미리 보기"
      aside={
        <ActionButton
          tone="text"
          aria-expanded={open}
          aria-controls={id}
          aria-label={`미리 보기 ${label}`}
          onClick={() => setOpen(!open)}
          className="aria-expanded:bg-transparent aria-expanded:text-gym-accent-text sm:hidden"
        >
          {label}
        </ActionButton>
      }
    >
      <div id={id} className={cn('flex flex-col gap-gym-8', !open && 'max-sm:hidden')}>
        <p className="text-gym-label-14 text-gym-muted">회원 앱의 실제 모습과 조금 다를 수 있어요.</p>
        <SectionTitle inner className={LABEL}>회원 앱 목록</SectionTitle>
        <div className={CARD}>
          <p className={cn('text-gym-body-16 font-bold', !title && 'text-gym-muted')}>{title ?? NO_TITLE}</p>
          {meta}
        </div>
        <SectionTitle inner className={LABEL}>회원 앱 상세</SectionTitle>
        <div className={CARD}>
          <p className={cn('text-gym-heading-17 font-extrabold', !title && 'text-gym-muted')}>{title ?? NO_TITLE}</p>
          {meta}
          <p className={cn('mt-gym-12 whitespace-pre-wrap', !body && 'text-gym-muted')}>
            {body ?? '본문이 여기에 보여요'}
          </p>
        </div>
      </div>
    </Panel>
  )
}

const NO_TITLE = '제목이 여기에 보여요'
const LABEL = 'mt-gym-8 text-gym-label-14 font-bold'
const CARD = 'rounded-gym-16 border border-gym-line p-gym-16'
