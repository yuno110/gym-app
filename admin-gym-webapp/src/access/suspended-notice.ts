import type { CommandWords } from '@/command/command-words'
import type { NoticeText } from '@/ui/CommandNotice'
import type { useSuspendedCheck } from './check-suspended'

/** 안내의 제목과 본문을 이은 한 줄. 위쪽 안내가 화면 밖일 때도 보이게 막힌 버튼의 실행 줄(FormBar의 note)에 둔다. */
export const noticeLine = (notice: NoticeText | undefined) => notice && `${notice.title}. ${notice.text}`

/**
 * 409 STATE_CHANGED의 안내. 정지부터 확인하고, 정지가 아닐 때만 그 화면의 까닭(changed)을 보인다.
 * 확인하는 중과 확인 실패의 문구는 [확정 U102]이고 여기에만 둔다. 정지됐을 때는 시안 8 edit-now-suspended의 문구다.
 *
 *   <ConfirmDialog rejected={suspendedNotice(check, WORDS, CHANGED)} … />
 *
 * 입력하는 화면이 아니면(삭제, 회수) noInput을 준다. 남아 있는 입력을 말하지 않는다.
 */
export function suspendedNotice(
  { result, again, rechecking }: ReturnType<typeof useSuspendedCheck>,
  { notDone, doAgain }: CommandWords,
  changed: NoticeText,
  { noInput = false } = {},
): NoticeText | undefined {
  const button = { label: '다시 확인', onPress: again, busy: rechecking }
  switch (result) {
    case 'checking':
    // 화면이 곧 바뀐다.
    case 'left':
      return { title: '센터 상태를 확인하고 있어요', text: notDone, button: rechecking ? button : undefined }
    case 'unknown':
      return { title: '센터 상태를 확인하지 못했어요', text: `${notDone} 센터 상태를 다시 확인해 주세요.`, button }
    case 'suspended':
      return {
        title: '그사이 센터가 정지됐어요',
        text: `${notDone} ${noInput ? '' : '입력한 내용은 이 화면에 그대로 있어요. '}정지가 풀리면 ${doAgain}`,
      }
    case 'active':
      return changed
    case null:
      return undefined
  }
}
