import type { ReactNode } from 'react'
import { ActionLink } from '@/ui/ActionLink'
import { Notice } from '@/ui/Notice'
import { DropButton } from './DropButton'
import type { Kept } from './notice-draft'
import { ifLeft, ifMissing, REMOVE_UNSURE, SAVE_UNSURE, UNSURE } from './notice-form'

// 게시, 수정, 삭제의 응답을 받지 못했을 때 목록과 상세 위에 두는 안내.
// 됐는지는 화면이 판정하지 않고 사용자가 보고 고른다. 정지 센터의 직원에게는 다시 하라는 말을 하지 않는다.

type PublishProps = {
  lost: Kept
  /** 공지 작성의 주소. 다시 게시할 수 없으면 비운다. */
  write: string | undefined
  /** 목록에 있어 더 할 일이 없다. */
  onFound: () => void
}

export function LostPublish({ lost, write, onFound }: PublishProps) {
  return (
    <Notice tone="warn" title={UNSURE}>
      {write && <p>{ifMissing(lost)}</p>}
      {/* 휴대폰에서는 아이콘 자리까지 써서 두 버튼을 한 줄에 둔다. */}
      <div className="mt-gym-8 flex flex-wrap gap-gym-8 max-sm:-ml-7.5">
        <DropButton tone="neutral" of={lost} onDrop={onFound}>
          목록에 있어요
        </DropButton>
        {write && <ActionLink to={write}>쓰던 내용 열기</ActionLink>}
      </div>
    </Notice>
  )
}

export function LostRemove({ lost, writable }: { lost: Kept; writable: boolean }) {
  return (
    <Notice tone="warn" title={REMOVE_UNSURE}>
      {writable && <p>{ifLeft(lost)}</p>}
    </Notice>
  )
}

/** 상세에서는 바로 아래에 지금 내용이 있다. 목록에서는 어느 공지인지 말하고 그리로 가는 버튼을 준다. */
export function LostUpdate({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <Notice tone="warn" title={SAVE_UNSURE} action={action}>
      <p>{children}</p>
    </Notice>
  )
}
