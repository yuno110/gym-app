import { Building, Plus, RotateCw, Search } from 'lucide-react'
import { useEffect, useId } from 'react'
import { useParams } from 'react-router'
import type { StaffCenters } from '../../../../../contracts/generated/admin/types.gen.js'
import { leaveCenter } from '@/access/center-selection'
import { useEnterCenter } from '@/access/use-enter-center'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { IconButton } from '@/ui/IconButton'
import { ListHead } from '@/ui/ListHead'
import { ListRow, RowLink } from '@/ui/ListRow'
import { SearchField } from '@/ui/SearchField'
import { SplitView } from '@/ui/SplitView'
import { StateBlock } from '@/ui/StateBlock'
import { useListSearch } from '@/ui/use-list-search'
import { useScreenTitle } from '@/ui/use-screen-title'
import { CENTERS, stateName } from './center-text'
import { CenterDetail } from './CenterDetail'
import { useStaffCenters } from './centers-queries'

/** AW-70 센터 목록과 AW-72 센터 상세. 목록은 앱 관리자의 첫 화면이다. 두 주소가 이 화면 하나를 그린다. */
export function CentersPage() {
  const { centerId } = useParams()
  // 상세의 주소로 열렸으면 초점은 그 제목이 받는다.
  const titleRef = useScreenTitle(centerId === undefined)
  const [titleId, staleId] = [useId(), useId()]
  const { data: centers, isError, isFetching, refetch } = useStaffCenters()
  const { found, search, clearSearch } = useListSearch(centers, ({ name, address }) => `${name} ${address}`)

  // 메뉴로 왔든 뒤로 왔든 목록이나 상세에 있으면 센터에서 나온 것이다.
  useEffect(leaveCenter, [])

  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  const failed = isError && !isFetching
  return (
    <SplitView
      titleId={titleId}
      detailLabel="센터 상세"
      detailOpen={centerId !== undefined}
      list={
        <>
          <ListHead
            titleId={titleId}
            titleRef={titleRef}
            title="센터 목록"
            count={found && `${found.length}곳`}
            actions={
              <>
                <IconButton tone="neutral" icon={RotateCw} label="센터 목록 다시 읽기" onClick={reload} />
                <ActionLink to={`${CENTERS}/new`} tone="primary">
                  <Plus aria-hidden="true" strokeWidth={1.8} className="-mt-gym-2 size-gym-icon-20" />
                  센터 생성
                </ActionLink>
              </>
            }
          >
            <SearchField label="센터 이름이나 주소로 찾기" placeholder="센터 이름이나 주소" search={search} />
            {centers && failed && <StateBlock kind="stale" id={staleId} onRetry={retry} />}
          </ListHead>
          {!centers && !failed && <StateBlock kind="loading" title="센터 목록을 불러오고 있어요" />}
          {!centers && failed && <StateBlock kind="error" title="센터 목록을 불러오지 못했어요" onRetry={retry} />}
          {centers?.length === 0 && (
            <StateBlock kind="empty" icon={Building} title="아직 센터가 없어요" lines={['센터를 만들면 여기에 보여요.']} />
          )}
          {centers && centers.length > 0 && found?.length === 0 && (
            <StateBlock
              kind="empty"
              icon={Search}
              title="찾는 센터가 없어요"
              lines={['이름이나 주소를 다시 확인해 주세요.']}
              action={<ActionButton onClick={clearSearch}>검색 지우기</ActionButton>}
            />
          )}
          {centers && isFetching && (
            <p role="status" className="sr-only">
              센터 목록을 불러오고 있어요
            </p>
          )}
          {found && found.length > 0 && (
            // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
            <ul inert={isFetching} className={cn('max-sm:grid max-sm:gap-gym-8', isFetching && 'opacity-50')}>
              {found.map((center) => (
                <CenterRow
                  key={center.centerId}
                  center={center}
                  current={center.centerId === centerId}
                  blockedBy={failed ? staleId : undefined}
                />
              ))}
            </ul>
          )}
        </>
      }
      detail={
        centerId ? (
          <CenterDetail key={centerId} centerId={centerId} />
        ) : (
          centers &&
          centers.length > 0 && (
            <div className="grid flex-1">
              <StateBlock
                kind="empty"
                icon={Building}
                title="센터를 골라 주세요"
                lines={['목록에서 고르면 여기에 상세가 보여요.']}
              />
            </div>
          )
        )
      }
    />
  )
}

type RowProps = {
  center: StaffCenters[number]
  /** 옆에 상세가 열려 있는 줄 */
  current: boolean
  /** 들어가지 못하게 할 때 그 이유 문장의 id */
  blockedBy?: string
}

/** 줄을 누르면 상세가 열리고, "들어가기"는 그 센터의 수업 일정으로 간다. */
function CenterRow({ center, current, blockedBy }: RowProps) {
  const enter = useEnterCenter()
  const { centerId, name, address, centerStatus, headIssued } = center
  return (
    <ListRow
      current={current}
      className={cn(
        'grid items-center gap-x-gym-8',
        "max-sm:grid-cols-[minmax(0,1fr)_auto_auto] max-sm:gap-y-gym-8 max-sm:py-gym-12 max-sm:[grid-template-areas:'main_main_chip'_'head_enter_enter']",
        "sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-y-gym-6 sm:[grid-template-areas:'main_main_enter'_'chip_head_enter']",
      )}
    >
      <RowLink to={`${CENTERS}/${centerId}`} current={current} className="min-w-0 [grid-area:main]">
        <span className="block text-gym-body-16 font-bold">{name}</span>
        <span className="block text-gym-small-13 text-gym-muted">{address}</span>
      </RowLink>
      <div className="flex [grid-area:chip] max-sm:self-start">
        <Chip tone={centerStatus === 'active' ? 'accent' : 'warn'}>{stateName(centerStatus)}</Chip>
      </div>
      <div className="min-w-0 text-gym-small-13 [grid-area:head]">
        <p className={headIssued ? undefined : 'font-bold'}>{headIssued ? '최고 관리자 발급됨' : '최고 관리자 미발급'}</p>
        {!headIssued && <p className="text-gym-muted">회원 앱에서 아직 검색되지 않아요</p>}
      </div>
      <ActionButton
        aria-label={`${name}, ${address} 센터 들어가기`}
        blocked={blockedBy !== undefined}
        aria-describedby={blockedBy}
        onClick={() => enter(center)}
        // 줄 전체를 덮는 링크보다 위에 둔다.
        className="relative [grid-area:enter]"
      >
        들어가기
      </ActionButton>
    </ListRow>
  )
}
