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
import { useOpeningPress } from '@/ui/use-opening-press'
import { useScreenTitle } from '@/ui/use-screen-title'
import { LostPublish, LostRemove, LostUpdate } from './LostNotices'
import { dropNotice, useLostNotice } from './notice-draft'
import { NoticeDetail } from './NoticeDetail'
import { forgetNotice, publishedLabel, useNotices } from './notices-queries'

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
  const lostUpdate = useLostNotice(center.centerId, { task: 'update' })
  /** 목록의 줄에 보이는 제목. 저장됐으면 고친 제목이고 아니면 고치기 전의 제목이다. 목록에 없을 때만 고치던 제목을 쓴다. */
  const lostUpdateTitle =
    lostUpdate && (notices?.find((it) => it.announcementId === lostUpdate.announcementId) ?? lostUpdate.form).title
  /** 지워졌는지 모르는 공지. 목록을 보고 다른 공지를 열거나 목록을 다시 읽으면 안내를 거둔다. */
  const lostRemove = useLostNotice(center.centerId, { task: 'delete' })
  const isOpening = useOpeningPress(lostRemove)
  // 확인창의 삭제를 이어 누른 것이 목록의 줄을 눌러도 안내는 남는다. 목록을 아직 읽지 못했어도 남긴다.
  function endLostRemove() {
    if (lostRemove && !isFetching && !failed && !isOpening()) dropNotice(lostRemove)
  }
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
    forgetNotice(center.centerId, announcementId!)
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
                      endLostRemove()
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
              {lostRemove && <LostRemove lost={lostRemove} writable={writable} />}
              {lostUpdate && lostUpdate.announcementId !== announcementId && (
                <LostUpdate action={<ActionLink to={`${base}/${lostUpdate.announcementId}`}>공지 보기</ActionLink>}>
                  “{lostUpdateTitle}” 공지예요.
                </LostUpdate>
              )}
              {lost && (
                <LostPublish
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
                          onOpen={endLostRemove}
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

type RowProps = { notice: Announcements[number]; to: string; current: boolean; onOpen: () => void }

function NoticeRow({ notice, to, current, onOpen }: RowProps) {
  const { title, isPinned, publishedAt } = notice
  return (
    <ListRow current={current} className="flex items-start justify-between gap-gym-12">
      <RowLink to={to} current={current} onClick={onOpen} className="min-w-0 flex-1">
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
