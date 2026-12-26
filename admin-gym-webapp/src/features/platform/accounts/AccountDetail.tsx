import { CircleAlert, RotateCw } from 'lucide-react'
import { useId, type ReactNode, type RefObject } from 'react'
import type { StaffAccount } from '../../../../../contracts/generated/admin/types.gen.js'
import { isMissingTarget } from '@/api/errors'
import { DetailBack } from '@/frame/DetailBack'
import { cn } from '@/lib/utils'
import { currentCredential } from '@/session/session'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { DetailTitle } from '@/ui/DetailTitle'
import { FactGrid } from '@/ui/FactGrid'
import { IconButton } from '@/ui/IconButton'
import { Panel } from '@/ui/Panel'
import { SectionTitle } from '@/ui/SectionTitle'
import { StateBlock } from '@/ui/StateBlock'
import { TemporaryPasswordDialog } from '@/ui/TemporaryPasswordDialog'
import { UnseenPasswords } from '@/ui/UnseenPasswords'
import { PASSWORD_NEXT, type ShownPassword } from '@/ui/use-issued-password'
import { useScreenTitle } from '@/ui/use-screen-title'
import { CENTERS, CHECK_RECORDS } from '../centers/center-text'
import type { useStaffCenters } from '../centers/centers-queries'
import { ACCOUNTS, centerName, centerOf, roleName, type StaffCenter } from './account-text'
import { useStaffAccount, type HeadAccount } from './accounts-queries'
import { useHeadReset, WORDS, type HeadReset } from './use-head-reset'

/** 이름을 맞출 센터 목록. 계정마다 다시 읽지 않게 목록 화면이 읽은 것을 받는다. */
export type CentersQuery = Pick<ReturnType<typeof useStaffCenters>, 'data' | 'isFetching' | 'refetch'>

type Props = {
  accountId: string
  centers: CentersQuery
  /** 방금 받은 임시 비밀번호. 계정을 만든 직후에는 생성 화면이 넘긴 것이 있다. */
  password: ShownPassword
}

/** AW-76 계정 상세. accountId를 key로 준다. 목록에서 받은 값을 믿지 않고 새로 읽는다. */
export function AccountDetail({ accountId, centers, password }: Props) {
  // 창이 열려 있는 동안 초점은 창에 있다. 닫으면 제목이 받는다.
  const titleRef = useScreenTitle(!password.dialog.issued)
  const staleId = useId()
  const { data: account, error, isFetching, refetch } = useStaffAccount(accountId)
  const failed = error !== null && !isFetching
  const center = account && centerOf(account, centers.data)
  /** 이름을 찾지 못해 센터 목록을 읽는 중이면 그것도 기다린다. */
  const isReading = isFetching || (account?.role === 'head' && !center && centers.isFetching)

  function reread() {
    // 누른 버튼이 사라질 수 있으므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    void refetch({ cancelRefetch: false })
    void centers.refetch({ cancelRefetch: false })
  }

  return (
    <>
      <DetailBack to={ACCOUNTS} label="계정 목록으로" />
      <header className={account ? 'flex items-start justify-between gap-gym-12' : 'sr-only'}>
        <div
          className={cn(
            'flex min-h-gym-touch-min min-w-0 flex-1 flex-wrap items-center gap-x-gym-12 gap-y-gym-4',
            isReading && 'opacity-50',
          )}
        >
          <DetailTitle ref={titleRef} className="min-w-0 wrap-anywhere">
            {account?.loginId ?? '계정 상세'}
          </DetailTitle>
          {account && <Chip tone={account.role === 'head' ? 'accent' : 'surface'}>{roleName(account)}</Chip>}
        </div>
        {account && <IconButton tone="surface" icon={RotateCw} label="계정 상세 다시 읽기" onClick={reread} />}
      </header>
      {/* 목록이 함께 보이는 폭에서는 목록 위에 있다. */}
      <div className="contents lg:hidden">
        <UnseenPasswords centerId={null} onRead={() => titleRef.current?.focus()} />
      </div>
      {!account && (
        <div className="lg:grid lg:flex-1">
          {isFetching ? (
            <StateBlock kind="loading" title="계정 정보를 불러오고 있어요" />
          ) : error && isMissingTarget(error.result) ? (
            <StateBlock
              kind="empty"
              icon={CircleAlert}
              title="이 계정을 볼 수 없어요"
              lines={['계정 목록에서 다시 확인해 주세요.']}
              action={<ActionLink to={ACCOUNTS}>계정 목록으로</ActionLink>}
            />
          ) : (
            <StateBlock kind="error" title="계정 정보를 불러오지 못했어요" onRetry={reread} />
          )}
        </div>
      )}
      {account && failed && <StateBlock kind="stale" id={staleId} onRetry={reread} />}
      {account && isReading && (
        <p role="status" className="sr-only">
          계정 정보를 불러오고 있어요
        </p>
      )}
      {account && (
        // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 두고 누르지 못하게 한다.
        <div inert={isReading} className={cn('flex flex-col gap-gym-12 sm:gap-gym-20', isReading && 'opacity-50')}>
          <Panel title="계정 정보" aria-label="계정 정보">
            <FactGrid
              facts={[
                { name: '아이디', lines: [account.loginId] },
                { name: '역할', lines: [roleName(account)] },
                ...(account.role === 'head'
                  ? [
                      {
                        name: '센터',
                        lines: [centerName(account, centers.data, centers.isFetching)],
                        to: center && `${CENTERS}/${center.centerId}`,
                        help: center?.address,
                      },
                    ]
                  : []),
              ]}
            />
          </Panel>
          {account.role === 'head' ? (
            <HeadPassword
              account={account}
              center={center}
              staleId={failed ? staleId : undefined}
              showPassword={password.show}
              titleRef={titleRef}
            />
          ) : (
            <PasswordPanel note={appAdminNote(account)} />
          )}
        </div>
      )}
      <TemporaryPasswordDialog
        {...password.dialog}
        finalFocus={() => (password.goesToTitle() ? titleRef.current : false)}
      />
    </>
  )
}

/** 앱 관리자의 비밀번호를 초기화하는 길은 화면에 없다. */
const appAdminNote = ({ accountId }: StaffAccount) =>
  accountId === currentCredential()?.accountId
    ? '내 비밀번호는 오른쪽 위 계정 메뉴에서 바꿔 주세요.'
    : '앱 관리자의 비밀번호는 본인이 계정 메뉴에서 바꿔요. 잊었다면 서버에서 초기화해야 해요.'

function PasswordPanel({ note, noteId, button }: { note: string; noteId?: string; button?: ReactNode }) {
  return (
    <section
      aria-label="비밀번호"
      className="flex flex-wrap items-center justify-between gap-x-gym-24 gap-y-gym-12 rounded-gym-20 bg-gym-surface p-gym-16 sm:px-gym-24 sm:py-gym-20 lg:max-xl:px-gym-20"
    >
      <div className="min-w-0 flex-[1_1_260px]">
        <SectionTitle className="text-gym-heading-17 font-extrabold">비밀번호</SectionTitle>
        <p id={noteId} className="text-gym-label-14 text-gym-muted">
          {note}
        </p>
      </div>
      {button}
    </section>
  )
}

/** 초기화를 막은 까닭. 버튼 옆에 있다. */
const WHY: Record<NonNullable<HeadReset['why']>, string> = {
  'issue-lost':
    `이 센터의 최고 관리자 계정이 생성됐는지 확인하지 못했어요. 결과가 확인될 때까지 비밀번호를 초기화하거나 전달하지 마세요. ${CHECK_RECORDS}`,
  issuing: '이 센터의 최고 관리자 계정을 생성하는 중이에요.',
  lost: `${WORDS.unknown}. ${WORDS.doNotRepeat} 전에 만든 임시 비밀번호도 전달하지 말고, 최고 관리자가 지금 비밀번호로 로그인되는지 확인해 주세요. 로그인되는데도 초기화해야 하면 브라우저를 새로고침한 뒤 다시 해 주세요.`,
  'no-center': '센터를 확인하지 못해 초기화할 수 없어요. 다시 읽어서 어느 센터의 계정인지 확인해 주세요.',
}
const OVER =
  '앞서 보낸 초기화가 됐을 수 있어요. 최고 관리자가 지금 비밀번호로 로그인하지 못할 때만 다시 초기화해 주세요.'
const FORGOT = '최고 관리자가 비밀번호를 잊었을 때 임시 비밀번호를 새로 만들어요.'

type HeadProps = {
  account: HeadAccount
  center: StaffCenter | undefined
  staleId?: string
  showPassword: ShownPassword['show']
  /** 여는 버튼이 막혔을 때 초점을 받을 상세의 제목 */
  titleRef: RefObject<HTMLElement | null>
}

function HeadPassword({ titleRef, ...props }: HeadProps) {
  const { running, why, isOver, noteId, blockedBy, ask, dialog } = useHeadReset(props)
  return (
    <>
      <PasswordPanel
        note={why ? WHY[why] : isOver ? OVER : FORGOT}
        noteId={noteId}
        button={
          <ActionButton
            tone="danger"
            busy={running}
            blocked={blockedBy !== undefined}
            aria-describedby={blockedBy ?? noteId}
            onClick={ask}
            className="shrink-0 max-sm:flex-[1_0_100%]"
          >
            {running ? WORDS.running : '비밀번호 초기화'}
          </ActionButton>
        }
      />
      <ResetDialog dialog={dialog} titleRef={titleRef} />
    </>
  )
}

const EFFECTS = {
  title: '초기화하면',
  lines: [
    '지금 비밀번호와 전에 만든 임시 비밀번호는 바로 못 쓰게 돼요.',
    '로그인한 모든 기기에서 로그아웃돼요.',
    PASSWORD_NEXT,
    '최고 관리자는 로그인할 때 새 비밀번호를 정해야 해요.',
  ],
}

function ResetDialog({ dialog, titleRef }: { dialog: HeadReset['dialog'] } & Pick<HeadProps, 'titleRef'>) {
  const { open, asked, command, rejected, close, send, goesToTitle } = dialog
  if (!asked) return null
  const { account, center } = asked
  return (
    <ConfirmDialog
      title="비밀번호를 초기화할까요?"
      open={open}
      onClose={close}
      command={command}
      onRun={send}
      words={WORDS}
      facts={[
        { name: '센터', lines: [center.name, center.address] },
        { name: '아이디', lines: [account.loginId] },
      ]}
      effects={EFFECTS}
      needsReason
      rejected={rejected}
      howToCheck="최고 관리자가 지금 비밀번호로 로그인되는지 확인해 주세요."
      lastResort={CHECK_RECORDS}
      finalFocus={() => (goesToTitle() ? titleRef.current : true)}
      danger
    />
  )
}
