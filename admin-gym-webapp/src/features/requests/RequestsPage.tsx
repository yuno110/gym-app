import { RotateCw, Search, UserRound } from 'lucide-react'
import { useId } from 'react'
import { useParams } from 'react-router'
import { useCenterScope } from '@/access/scope'
import { DetailBack } from '@/frame/DetailBack'
import { genderLabel } from '@/lib/gender'
import { phoneLabel } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { Chip } from '@/ui/Chip'
import { IconButton } from '@/ui/IconButton'
import { ListHead } from '@/ui/ListHead'
import { ListRow, RowLink } from '@/ui/ListRow'
import { Paged } from '@/ui/Paged'
import { SearchField } from '@/ui/SearchField'
import { SplitView } from '@/ui/SplitView'
import { StateBlock } from '@/ui/StateBlock'
import { useListSearch } from '@/ui/use-list-search'
import { useScreenTitle } from '@/ui/use-screen-title'
import { requestedLabel, type JoinRequest } from './request-form'
import { useJoinRequests } from './requests-queries'
import { RequestReview } from './RequestReview'

const PAGE_SIZE = 50

/** 번호는 010-0000-0000, 010 0000 0000, 01000000000 가운데 어느 꼴로 적어도 찾는다. */
function searchTextOf({ name, phone }: JoinRequest) {
  const label = phoneLabel(phone)
  return [name, label, label.replaceAll('-', ' '), label.replaceAll('-', '')].join('\n')
}

/** AW-10 등록 신청 목록과 AW-11 신청 검토. 두 주소가 이 화면 하나를 그린다. */
export function RequestsPage() {
  const { joinRequestId } = useParams()
  const base = `/centers/${useCenterScope()?.centerId}/requests`
  // 검토의 주소로 열렸으면 초점은 검토의 제목이 받는다.
  const titleRef = useScreenTitle(joinRequestId === undefined)
  const [titleId, staleId] = [useId(), useId()]
  const list = useJoinRequests()
  const { data: requests, isError, isFetching, refetch } = list
  const { found, search, clearSearch } = useListSearch(requests, searchTextOf)
  const failed = isError && !isFetching

  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  return (
    <>
      {joinRequestId && <DetailBack to={base} label="등록 신청 목록으로" />}
      <SplitView
        titleId={titleId}
        detailLabel="신청 검토"
        detailOpen={joinRequestId !== undefined}
        list={
          <>
            <ListHead
              titleId={titleId}
              titleRef={titleRef}
              title="등록 신청"
              count={found?.length ? `${found.length}건` : undefined}
              actions={<IconButton tone="neutral" icon={RotateCw} label="등록 신청 다시 읽기" onClick={reload} />}
            >
              <SearchField label="이름이나 번호로 찾기" placeholder="이름이나 번호" search={search} />
              {requests && failed && <StateBlock kind="stale" id={staleId} onRetry={retry} />}
            </ListHead>
            {!requests && !failed && <StateBlock kind="loading" title="등록 신청을 불러오고 있어요" />}
            {!requests && failed && <StateBlock kind="error" title="등록 신청을 불러오지 못했어요" onRetry={retry} />}
            {requests?.length === 0 && (
              <StateBlock kind="empty" icon={UserRound} title="승인을 기다리는 신청이 없어요" />
            )}
            {requests && requests.length > 0 && found?.length === 0 && (
              <StateBlock
                kind="empty"
                icon={Search}
                title="조건에 맞는 신청이 없어요"
                lines={['이름이나 번호를 다시 확인해 주세요.']}
                action={<ActionButton onClick={clearSearch}>검색 지우기</ActionButton>}
              />
            )}
            {requests && isFetching && (
              <p role="status" className="sr-only">
                등록 신청을 불러오고 있어요
              </p>
            )}
            {found && found.length > 0 && (
              // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
              <div inert={isFetching} className={cn(isFetching && 'opacity-50')}>
                <Paged items={found} size={PAGE_SIZE} resetKey={search.value} moreLabel={(count) => `${count}건 더 보기`}>
                  {(shown) => (
                    <ul className="max-sm:grid max-sm:gap-gym-8">
                      {shown.map((request) => (
                        <RequestRow
                          key={request.joinRequestId}
                          request={request}
                          to={`${base}/${request.joinRequestId}`}
                          current={request.joinRequestId === joinRequestId}
                        />
                      ))}
                    </ul>
                  )}
                </Paged>
              </div>
            )}
          </>
        }
        detail={
          joinRequestId ? (
            <RequestReview key={joinRequestId} joinRequestId={joinRequestId} list={list} base={base} />
          ) : (
            requests && (
              <div className="grid flex-1">
                <StateBlock
                  kind="empty"
                  icon={UserRound}
                  title="신청을 골라 주세요"
                  lines={['목록에서 고르면 여기에서 승인하거나 거절할 수 있어요.']}
                />
              </div>
            )
          )
        }
      />
    </>
  )
}

function RequestRow({ request, to, current }: { request: JoinRequest; to: string; current: boolean }) {
  const { name, phone, birthDate, gender, requestedAt, consented } = request
  return (
    <ListRow current={current} className="flex items-start gap-gym-12">
      <RowLink to={to} current={current} className="min-w-0 flex-1">
        <span className="block text-gym-body-16 font-bold">{name}</span>
        <span className="block text-gym-small-13 whitespace-nowrap text-gym-muted max-sm:text-gym-body-15 max-sm:font-semibold max-sm:text-gym-text">
          {phoneLabel(phone)}
        </span>
        <span className="block text-gym-small-13 text-gym-muted">
          <span className="whitespace-nowrap">{birthDate}</span> · {genderLabel(gender)}
        </span>
      </RowLink>
      <div className="flex flex-col items-end gap-gym-4">
        <span className="text-gym-small-13 leading-(--gym-body-16-lh) whitespace-nowrap text-gym-muted">
          {requestedLabel(requestedAt).slice(5)}
        </span>
        {!consented && <Chip tone="warn">동의 확인 안 됨</Chip>}
      </div>
    </ListRow>
  )
}
