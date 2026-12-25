import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import type { StaffIssued } from '../../../../../contracts/generated/admin/types.gen.js'
import { errorHandling } from '@/api/errors'
import { dropUnknown } from '@/command/command-store'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock, useVersionedBlock } from '@/command/use-command'
import { rereadQueries } from '@/lib/query'
import type { NoticeText } from '@/ui/CommandNotice'
import { showToast } from '@/ui/show-toast'
import type { ShownPassword } from '@/ui/use-issued-password'
import { restartFromList } from '../centers/centers-queries'
import type { StaffCenter } from './account-text'
import { ACCOUNT_REREADS, RESET, resetHeadOf, type HeadAccount } from './accounts-queries'

export const WORDS = commandWords('초기화')

const CHANGED: NoticeText = {
  title: '그사이 계정이 바뀌었어요',
  text: '초기화하지 않았어요. 돌아가면 계정 정보를 다시 읽어요.',
}
/** 화면의 검사는 지났지만 서버가 받지 않았다. 계정이 없는 때도 같은 코드라 까닭을 단정하지 않는다. */
const REFUSED: NoticeText = {
  title: '계정 정보를 다시 확인해 주세요',
  text: `${WORDS.notDone} 돌아가면 계정 정보를 다시 읽어요.`,
}
const DENIED = '비밀번호를 초기화하지 않았어요. 계정 목록에서 다시 확인해 주세요.'

type Props = {
  /** 지금 상세에 보이는 계정. 다시 읽으면 새 값이 온다. */
  account: HeadAccount
  /** 그 계정의 센터. 찾지 못했으면 없다. */
  center: StaffCenter | undefined
  /** 새로 읽지 못했다는 안내의 id. 새로 읽은 값이면 비운다. */
  staleId?: string
  /** 방금 받은 임시 비밀번호를 창에 보인다. 받은 값이 든 묶음은 이 화면의 함수들이 오래 붙들므로 받지 않는다. */
  showPassword: ShownPassword['show']
}

/**
 * 최고 관리자의 비밀번호 초기화. 이 센터의 계정 생성이 처리 중이거나 결과를 모르는 동안에도 막는다. 계정마다 새로 만들어지는 상세에서 쓴다.
 * 읽은 버전을 함께 보내므로, 결과를 모르던 것은 다시 읽은 버전이 그보다 오르면 더는 처리될 수 없다. 그때 다시 열어 준다.
 */
export function useHeadReset({ account, center, staleId, showPassword }: Props) {
  const { accountId, centerId, loginId, version } = account
  const subject = { operation: 'reset_head', centerId: null, input: { accountId } } as const
  const block = useVersionedBlock(subject, version)
  const issue = useCommandBlock({ operation: 'issue_head', centerId, input: { loginId } })
  const [open, setOpen] = useState(false)
  // 닫히는 동안에도 앞의 내용을 두려고 창이 닫혀도 비우지 않는다. 뒤에서 계정을 다시 읽어도 창의 내용은 바뀌지 않는다.
  const [asked, setAsked] = useState<{ account: HeadAccount; center: StaffCenter } | null>(null)
  /** 여는 버튼이 막히거나 임시 비밀번호 창이 이어지므로 창이 닫힌 뒤 초점을 상세의 제목에 둔다. */
  const toTitle = useRef(false)
  const noteId = useId()

  const { state, run, reset } = useCommand<StaffIssued>((result) => {
    toTitle.current = true
    setOpen(false)
    // 서버에 물어 알았으면 임시 비밀번호가 오지 않는다. 위쪽 안내가 한 번 더 초기화하라고 알린다.
    if ('temporaryPassword' in result) showPassword({ loginId, password: result.temporaryPassword }, 'reset')
    else showToast(RESET)
  }, null)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const onSettled = useEffectEvent(() => {
    // 결과를 모를 때 다시 읽는 것은 변경을 맡은 곳이 한다.
    toTitle.current = true
    if (handling === 'recheck-access') restartFromList(DENIED)
    // 창이 열려 있는 동안 뒤의 화면을 미리 다시 읽는다.
    else if (state.kind === 'rejected') rereadQueries(null, ACCOUNT_REREADS)
  })
  useLayoutEffect(() => {
    if (state.kind === 'unknown' || state.kind === 'rejected') onSettled()
  }, [state])

  /** 결과를 모르는지. 창이 열려 있으면 창이 말한다. */
  const isLost = block === 'unknown' && !open
  /** 초기화를 막는 까닭. 버튼 옆의 글이 말한다. */
  const why = issue === 'unknown' ? 'issue-lost' : issue ? 'issuing' : isLost ? 'lost' : center ? null : 'no-center'
  return {
    running: block === 'running',
    why,
    /** 결과를 모르던 초기화가 이제 처리될 수 없다. 그것 때문인지는 모르지만 계정이 바뀌었다. */
    isOver: block === 'over',
    /** 버튼 옆의 글 */
    noteId,
    blockedBy: why || block === 'unknown' ? noteId : staleId,
    ask: () => {
      if (!center) return
      toTitle.current = false
      setAsked({ account, center })
      setOpen(true)
    },
    /** ResetDialog에 그대로 준다. */
    dialog: {
      open,
      asked,
      command: { state, reset },
      rejected: handling === 'reread' ? CHANGED : handling === 'fix-input' ? REFUSED : undefined,
      close: () => setOpen(false),
      send: (reason: string) => {
        if (!asked) return
        if (block === 'over') dropUnknown(subject)
        run(resetHeadOf(asked.account, reason))
      },
      goesToTitle: () => toTitle.current,
    },
  }
}

export type HeadReset = ReturnType<typeof useHeadReset>
