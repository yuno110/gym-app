import { KeyRound, Plus, RotateCw, Search } from 'lucide-react'
import { useId } from 'react'
import { useParams, useSearchParams } from 'react-router'
import type { StaffAccount } from '../../../../../contracts/generated/admin/types.gen.js'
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
import { UnseenPasswords } from '@/ui/UnseenPasswords'
import { useIssuedPassword, type ShownPassword } from '@/ui/use-issued-password'
import { useListSearch } from '@/ui/use-list-search'
import { useScreenTitle } from '@/ui/use-screen-title'
import { useStaffAccounts, useStaffCenters } from '../centers/centers-queries'
import { ACCOUNTS, centerName, roleName } from './account-text'
import { AccountDetail } from './AccountDetail'
import { HeadNewPage } from './HeadNewPage'

/**
 * AW-74 관리자 계정 목록, AW-75 최고 관리자 계정 생성, AW-76 계정 상세. 세 주소가 이 화면 하나를 그린다.
 * 생성 화면이 받은 임시 비밀번호를 만든 계정의 상세가 보이므로 여기서 맡는다.
 */
export function AccountsPage({ creating = false }: { creating?: boolean }) {
  const password = useIssuedPassword(null)
  const from = useSearchParams()[0].get('centerId')
  if (!creating) return <Accounts password={password} />
  // 다른 센터에서 다시 들어오면 처음부터 시작한다.
  return <HeadNewPage key={from} from={from} onIssued={(issued, detail) => password.show(issued, 'issued', detail)} />
}

function Accounts({ password }: { password: ShownPassword }) {
  const { accountId } = useParams()
  // 상세의 주소로 열렸으면 초점은 그 제목이 받는다.
  const titleRef = useScreenTitle(accountId === undefined)
  const titleId = useId()
  const { data: accounts, isError, isFetching, refetch } = useStaffAccounts()
  const centers = useStaffCenters()
  const { found, search, clearSearch } = useListSearch(accounts, ({ loginId }) => loginId)
  const failed = isError && !isFetching

  function reload() {
    void refetch({ cancelRefetch: false })
    void centers.refetch({ cancelRefetch: false })
  }
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  return (
    <SplitView
      titleId={titleId}
      detailLabel="계정 상세"
      detailOpen={accountId !== undefined}
      list={
        <>
          <ListHead
            titleId={titleId}
            titleRef={titleRef}
            title="관리자 계정 목록"
            count={found?.length ? `${found.length}개` : undefined}
            actions={<IconButton tone="neutral" icon={RotateCw} label="관리자 계정 목록 다시 읽기" onClick={reload} />}
          >
            <SearchField label="아이디로 찾기" placeholder="아이디" search={search} />
            <ActionLink to={`${ACCOUNTS}/new`} tone="primary">
              <Plus aria-hidden="true" strokeWidth={1.8} className="-mt-gym-2 size-gym-icon-20" />
              최고 관리자 계정 생성
            </ActionLink>
            <UnseenPasswords centerId={null} onRead={() => titleRef.current?.focus()} />
            {accounts && failed && <StateBlock kind="stale" onRetry={retry} />}
          </ListHead>
          {!accounts && !failed && <StateBlock kind="loading" title="관리자 계정을 불러오고 있어요" />}
          {!accounts && failed && <StateBlock kind="error" title="관리자 계정을 불러오지 못했어요" onRetry={retry} />}
          {found?.length === 0 && (
            <StateBlock
              kind="empty"
              icon={Search}
              title="찾는 아이디가 없어요"
              action={<ActionButton onClick={clearSearch}>검색어 지우기</ActionButton>}
            />
          )}
          {accounts && isFetching && (
            <p role="status" className="sr-only">
              관리자 계정을 불러오고 있어요
            </p>
          )}
          {found && found.length > 0 && (
            <ul className={cn('max-sm:grid max-sm:gap-gym-8', isFetching && 'opacity-50')}>
              {found.map((account) => (
                <AccountRow
                  key={account.accountId}
                  account={account}
                  center={account.role === 'head' ? centerName(account, centers.data, centers.isFetching) : undefined}
                  current={account.accountId === accountId}
                />
              ))}
            </ul>
          )}
        </>
      }
      detail={
        accountId ? (
          <AccountDetail key={accountId} accountId={accountId} centers={centers} password={password} />
        ) : (
          <div className="grid flex-1">
            <StateBlock
              kind="empty"
              icon={KeyRound}
              title="계정을 골라 주세요"
              lines={['목록에서 고르면 여기에 상세가 보여요.']}
            />
          </div>
        )
      }
    />
  )
}

function AccountRow({ account, center, current }: { account: StaffAccount; center?: string; current: boolean }) {
  return (
    <ListRow current={current} className="flex items-start justify-between gap-gym-12 sm:items-center">
      <RowLink to={`${ACCOUNTS}/${account.accountId}`} current={current} className="min-w-0 flex-1">
        <span className="block text-gym-body-16 font-bold wrap-anywhere">{account.loginId}</span>
        {center && <span className="block text-gym-small-13 text-gym-muted">{center}</span>}
      </RowLink>
      <Chip tone={account.role === 'head' ? 'accent' : 'plain'}>{roleName(account)}</Chip>
    </ListRow>
  )
}
