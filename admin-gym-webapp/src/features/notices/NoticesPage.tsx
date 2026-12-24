import { Megaphone, Plus, RotateCw, Search } from 'lucide-react'
import { useId, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import type { Announcements } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { FormBar } from '@/forms/FormBar'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { DetailBack } from '@/frame/DetailBack'
import { dateOf } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { IconButton } from '@/ui/IconButton'
import { ListHead } from '@/ui/ListHead'
import { ListRow, RowLink } from '@/ui/ListRow'
import { Notice } from '@/ui/Notice'
import { Paged } from '@/ui/Paged'
import { SearchField } from '@/ui/SearchField'
import { SplitView } from '@/ui/SplitView'
import { StateBlock } from '@/ui/StateBlock'
import { useListSearch } from '@/ui/use-list-search'
import { useScreenTitle } from '@/ui/use-screen-title'
import { DropButton } from './DropButton'
import { dropNotice, useLostNotice, type Kept } from './notice-draft'
import { ifMissing, UNSURE } from './notice-form'
import { NoticeDetail } from './NoticeDetail'
import { publishedLabel, useNotices } from './notices-queries'

const PAGE_SIZE = 50

const titleOf = ({ title }: Announcements[number]) => title

/** AW-40 공지 목록과 AW-42 공지 상세. 두 주소가 이 화면 하나를 그린다. */
export function NoticesPage() {
  const { announcementId } = useParams()
  const navigate = useNavigate()
  const center = useCenterScope()!
  const base = `/centers/${center.centerId}/notices`
  const canManage = allows(center, 'notice_manage')
  const writable = canWrite(center)
  // 상세의 주소로 열렸으면 초점은 상세의 제목이 받는다.
  const titleRef = useScreenTitle(announcementId === undefined)
  const titleId = useId()
  const { data: notices, isError, isFetching, refetch } = useNotices()
  const { found, search, clearSearch } = useListSearch(notices, titleOf)
  const failed = isError && !isFetching

  const lost = useLostNotice(center.centerId)
  /** 열어 보니 지워져 있던 공지. 다른 공지를 열거나 목록을 다시 읽으면 안내를 거둔다. */
  const [deletedId, setDeletedId] = useState<string | null>(null)
  if (deletedId !== null && announcementId !== undefined && announcementId !== deletedId) setDeletedId(null)

  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }
  function toFreshList() {
    setDeletedId(announcementId!)
    reload()
    void navigate(base, { replace: true })
  }

  const write = <NewLink to={`${base}/new`} writable={writable} />
  return (
    <>
      {announcementId && <DetailBack to={base} label="공지 목록으로" />}
      <SplitView
        titleId={titleId}
        detailLabel="공지 상세"
        detailOpen={announcementId !== undefined}
        list={
          <>
            <ListHead
              titleId={titleId}
              titleRef={titleRef}
              title="공지 목록"
              count={found?.length ? `${found.length}개` : undefined}
              actions={
                <>
                  <IconButton
                    tone="neutral"
                    icon={RotateCw}
                    label="공지 목록 다시 읽기"
                    onClick={() => {
                      setDeletedId(null)
                      reload()
                    }}
                  />
                  {canManage && <div className="contents max-sm:hidden">{write}</div>}
                </>
              }
            >
              <SearchField label="제목으로 찾기" placeholder="제목" search={search} />
              {deletedId !== null && announcementId === undefined && (
                <Notice tone="warn" title="이미 삭제된 공지예요.">
                  {!isFetching && !failed && <p>공지 목록을 새로 불러왔어요.</p>}
                </Notice>
              )}
              {lost && (
                <LostNotice
                  lost={lost}
                  write={writable ? `${base}/new` : undefined}
                  onFound={() => {
                    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
                    titleRef.current?.focus()
                    dropNotice(lost)
                  }}
                />
              )}
              {notices && failed && <StateBlock kind="stale" onRetry={retry} />}
            </ListHead>
            {!notices && !failed && <StateBlock kind="loading" title="공지를 불러오고 있어요" />}
            {!notices && failed && <StateBlock kind="error" title="공지를 불러오지 못했어요" onRetry={retry} />}
            {notices?.length === 0 && (
              <StateBlock
                kind="empty"
                icon={Megaphone}
                title="게시한 공지가 없어요"
                action={canManage && writable && <ActionLink to={`${base}/new`}>공지 작성</ActionLink>}
              />
            )}
            {notices && notices.length > 0 && found?.length === 0 && (
              <StateBlock
                kind="empty"
                icon={Search}
                title="제목이 맞는 공지가 없어요"
                action={<ActionButton onClick={clearSearch}>검색어 지우기</ActionButton>}
              />
            )}
            {notices && isFetching && (
              <p role="status" className="sr-only">
                공지를 불러오고 있어요
              </p>
            )}
            {found && found.length > 0 && (
              // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
              <div inert={isFetching} className={cn('max-sm:pb-gym-12', isFetching && 'opacity-50')}>
                <Paged items={found} size={PAGE_SIZE} resetKey={search.value} moreLabel={(count) => `${count}개 더 보기`}>
                  {(shown) => (
                    <ul className="max-sm:grid max-sm:gap-gym-8">
                      {shown.map((notice) => (
                        <NoticeRow
                          key={notice.announcementId}
                          notice={notice}
                          to={`${base}/${notice.announcementId}`}
                          current={notice.announcementId === announcementId}
                        />
                      ))}
                    </ul>
                  )}
                </Paged>
              </div>
            )}
            {canManage && (
              <div className="contents sm:hidden">
                <FormBar>{write}</FormBar>
              </div>
            )}
          </>
        }
        detail={
          announcementId ? (
            <NoticeDetail key={announcementId} announcementId={announcementId} base={base} onDeleted={toFreshList} />
          ) : (
            notices && (
              <div className="grid flex-1">
                <StateBlock
                  kind="empty"
                  icon={Megaphone}
                  title="공지를 골라 주세요"
                  lines={['목록에서 고르면 여기에 내용이 보여요.']}
                />
              </div>
            )
          )
        }
      />
    </>
  )
}

/** 공지 작성으로 가는 버튼. 정지 센터의 직원에게는 막힌 채로 보이고 상단의 안내를 이유로 가리킨다. */
function NewLink({ to, writable }: { to: string; writable: boolean }) {
  const content = (
    <>
      <Plus aria-hidden="true" strokeWidth={1.8} className="-mt-gym-2 size-gym-icon-20" />
      공지 작성
    </>
  )
  return writable ? (
    <ActionLink to={to} tone="primary" className="max-sm:flex-1">
      {content}
    </ActionLink>
  ) : (
    <ActionButton tone="primary" blocked aria-describedby={SUSPENDED_NOTE_ID} className="max-sm:flex-1">
      {content}
    </ActionButton>
  )
}

type LostProps = {
  lost: Kept
  /** 공지 작성의 주소. 다시 게시할 수 없으면 비운다. */
  write: string | undefined
  /** 목록에 있어 더 할 일이 없다. */
  onFound: () => void
}

/** 게시의 응답을 받지 못한 공지. 같은 공지가 목록에 있는지는 화면이 판정하지 않고 사용자가 보고 고른다. */
function LostNotice({ lost, write, onFound }: LostProps) {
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

function NoticeRow({ notice, to, current }: { notice: Announcements[number]; to: string; current: boolean }) {
  const { title, isPinned, publishedAt } = notice
  return (
    <ListRow current={current} className="flex items-start justify-between gap-gym-12">
      <RowLink to={to} current={current} className="min-w-0 flex-1">
        <span className="block text-gym-body-16 font-bold">{title}</span>
        <span className="block text-gym-small-13 whitespace-nowrap text-gym-muted">
          <span className="max-sm:hidden">{publishedLabel(publishedAt)}</span>
          <span className="sm:hidden">{dateOf(publishedAt)}</span>
        </span>
      </RowLink>
      {isPinned && <Chip tone="accent">고정</Chip>}
    </ListRow>
  )
}
