import { Building, RotateCw, Search } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { StaffCenters } from '../../../../../contracts/generated/admin/types.gen.js'
import { leaveCenter, useEnterCenter } from '@/access/center-selection'
import { cn } from '@/lib/utils'
import { ActionButton } from '@/ui/ActionButton'
import { Chip } from '@/ui/Chip'
import { IconButton } from '@/ui/IconButton'
import { ListHead } from '@/ui/ListHead'
import { SearchField } from '@/ui/SearchField'
import { SplitView } from '@/ui/SplitView'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { useStaffCenters } from './centers-queries'

/** AW-70 센터 목록. 앱 관리자의 첫 화면이다. 상세 자리와 센터 생성은 단계 7에서 붙인다. */
export function CentersPage() {
  const titleRef = useScreenTitle()
  const searchRef = useRef<HTMLInputElement>(null)
  const [titleId, staleId] = [useId(), useId()]
  const [search, setSearch] = useState('')
  const { data: centers, isError, isFetching, refetch } = useStaffCenters()

  // 메뉴로 왔든 뒤로 왔든 목록에 있으면 센터에서 나온 것이다.
  useEffect(leaveCenter, [])

  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }
  function clearSearch() {
    setSearch('')
    searchRef.current?.focus()
  }

  const failed = isError && !isFetching
  const found = centers && filterCenters(centers, search)
  return (
    <SplitView
      titleId={titleId}
      detailLabel="센터 상세"
      detailOpen={false}
      list={
        <>
          <ListHead
            titleId={titleId}
            titleRef={titleRef}
            title="센터 목록"
            count={found && `${found.length}곳`}
            actions={<IconButton tone="neutral" icon={RotateCw} label="센터 목록 다시 읽기" onClick={reload} />}
          >
            <SearchField
              ref={searchRef}
              label="센터 이름이나 주소로 찾기"
              placeholder="센터 이름이나 주소"
              value={search}
              onChange={setSearch}
            />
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
                <CenterRow key={center.centerId} center={center} blockedBy={failed ? staleId : undefined} />
              ))}
            </ul>
          )}
        </>
      }
      detail={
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
      }
    />
  )
}

/** 받은 배열 안에서만 거른다. 검색어를 서버나 주소로 보내지 않는다. */
function filterCenters(centers: StaffCenters, search: string): StaffCenters {
  const wanted = search.trim().toLowerCase()
  return centers.filter(({ name, address }) => `${name} ${address}`.toLowerCase().includes(wanted))
}

type RowProps = {
  center: StaffCenters[number]
  /** 들어가지 못하게 할 때 그 이유 문장의 id */
  blockedBy?: string
}

/** 휴대폰에서는 카드, 600px부터는 구분선이 있는 줄이다. */
function CenterRow({ center, blockedBy }: RowProps) {
  const enter = useEnterCenter()
  const { name, address, centerStatus, headIssued } = center
  return (
    <li
      className={cn(
        'grid min-h-gym-row-min items-center gap-x-gym-8 bg-gym-surface',
        "max-sm:grid-cols-[minmax(0,1fr)_auto_auto] max-sm:gap-y-gym-8 max-sm:rounded-gym-16 max-sm:py-gym-12 max-sm:pr-gym-12 max-sm:pl-gym-16 max-sm:[grid-template-areas:'main_main_chip'_'head_enter_enter']",
        "sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-y-gym-6 sm:border-b sm:border-gym-line sm:px-gym-20 sm:py-gym-10 sm:[grid-template-areas:'main_main_enter'_'chip_head_enter']",
      )}
    >
      <div className="min-w-0 [grid-area:main]">
        <p className="text-gym-body-16 font-bold">{name}</p>
        <p className="text-gym-small-13 text-gym-muted">{address}</p>
      </div>
      <div className="flex [grid-area:chip] max-sm:self-start">
        {centerStatus === 'active' && <Chip tone="accent">운영 중</Chip>}
        {centerStatus === 'suspended' && <Chip tone="warn">정지</Chip>}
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
        className="[grid-area:enter]"
      >
        들어가기
      </ActionButton>
    </li>
  )
}
