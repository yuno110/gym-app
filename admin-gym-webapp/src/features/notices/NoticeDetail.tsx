import { CircleAlert } from 'lucide-react'
import { useEffect, useEffectEvent } from 'react'
import { cn } from '@/lib/utils'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { publishedLabel, useNotice } from './notices-queries'

type Props = {
  announcementId: string
  /** 공지 목록의 주소 */
  base: string
  /** 이미 지워진 공지다. 목록으로 가서 알린다. */
  onDeleted: () => void
}

/** AW-42 공지 상세. 지금은 보기만 있다. 수정과 삭제는 4-5에서 붙인다. */
export function NoticeDetail({ announcementId, base, onDeleted }: Props) {
  // 제목은 읽는 동안에도 있다. 공지를 고르면 바로 초점을 받는다.
  const titleRef = useScreenTitle()
  const { data, failed, isFetching, deleted, refused, reload } = useNotice(announcementId)
  const leave = useEffectEvent(onDeleted)
  useEffect(() => {
    if (deleted) leave()
  }, [deleted])

  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  // 앞서 읽은 것이 있어도 지워졌거나 볼 수 없게 됐으면 보이지 않는다.
  const notice = deleted || refused ? undefined : data
  return (
    <>
      <header className={cn('flex items-start justify-between gap-gym-12', !notice && 'sr-only')}>
        <div className="flex min-w-0 flex-1 flex-col gap-gym-4 pt-gym-4">
          <div className="flex flex-wrap items-center gap-x-gym-12 gap-y-gym-4">
            <h2 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold text-balance sm:text-gym-title-26">
              {notice?.title ?? '공지 상세'}
            </h2>
            {notice?.isPinned && <Chip tone="accent">고정</Chip>}
          </div>
          {notice && (
            <p className="text-gym-muted">
              <span className="whitespace-nowrap">{publishedLabel(notice.publishedAt)}</span> 게시
            </p>
          )}
        </div>
      </header>
      {!notice && (
        <div className="grid lg:flex-1">
          {refused ? (
            <StateBlock
              kind="empty"
              icon={CircleAlert}
              title="이 공지를 볼 수 없어요"
              lines={['공지 목록에서 다시 확인해 주세요.']}
              action={<ActionLink to={base}>공지 목록으로</ActionLink>}
            />
          ) : failed && !deleted ? (
            <StateBlock kind="error" title="공지를 불러오지 못했어요" onRetry={retry} />
          ) : (
            <StateBlock kind="loading" title="공지를 불러오고 있어요" />
          )}
        </div>
      )}
      {notice && failed && <StateBlock kind="stale" onRetry={retry} />}
      {notice && isFetching && (
        <p role="status" className="sr-only">
          공지를 불러오고 있어요
        </p>
      )}
      {notice && (
        // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 둔다. 본문은 서식 없는 글자로만 보인다.
        <div className={cn('max-w-180 rounded-gym-20 bg-gym-surface p-gym-16 sm:p-gym-24', isFetching && 'opacity-50')}>
          <p className="whitespace-pre-wrap">{notice.body}</p>
        </div>
      )}
    </>
  )
}
