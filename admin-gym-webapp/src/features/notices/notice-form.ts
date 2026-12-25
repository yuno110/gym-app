import { z } from 'zod'
import { deleteAnnouncement, publishAnnouncement, updateAnnouncement } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { AnnouncementDetail, AnnouncementResult } from '../../../../contracts/generated/admin/types.gen.js'
import { toReply } from '@/api/result'
import type { Command } from '@/command/run-command'
import { addProblem, textProblem } from '@/forms/rules'
import { rereadQueries } from '@/lib/query'
import { trimEnds } from '@/lib/text'
import type { Fact } from '@/ui/FactGrid'
import { dropNotice, noticeKeeper, readNotice, type Kept } from './notice-draft'
import { forgetNotice } from './notices-queries'

/** 빈 입력. 고칠 곳의 요약도 이 차례다. */
export const EMPTY = { title: '', body: '', pin: 'off' }

export type NoticeForm = typeof EMPTY

export const TITLE = { label: '제목', max: 100 }
export const BODY = { label: '본문', max: 5000 }
export const PINS = [
  { id: 'off', name: '고정 안 함' },
  { id: 'on', name: '고정' },
]
export const PIN_HELP = '고정하면 회원 앱 공지 목록 맨 위에 계속 보여요.'

/** 앞뒤 공백까지 적은 그대로 보내므로 뺀 글자로 세지 않는다. */
export const noticeSchema = z
  .object({ title: z.string(), body: z.string(), pin: z.string() })
  .superRefine((form, context) => {
    addProblem(context, 'title', textProblem(form.title, { ...TITLE, empty: '제목을 입력해 주세요.' }))
    addProblem(context, 'body', textProblem(form.body, { ...BODY, empty: '본문을 입력해 주세요.' }))
  }) satisfies z.ZodType<NoticeForm>

export const isPinned = ({ pin }: Pick<NoticeForm, 'pin'>) => pin === 'on'

/** 보낼 값. 앱 관리자도 사유를 보내지 않는다. */
export const noticeInput = (form: NoticeForm) => ({ title: form.title, body: form.body, isPinned: isPinned(form) })

/** 저장된 공지를 입력 칸의 값으로 */
export const noticeForm = ({ title, body, isPinned }: Pick<AnnouncementDetail, 'title' | 'body' | 'isPinned'>): NoticeForm => ({
  title,
  body,
  pin: isPinned ? 'on' : 'off',
})

export const isSameNotice = (a: NoticeForm, b: NoticeForm) => a.title === b.title && a.body === b.body && a.pin === b.pin

/** 끝났을 때의 결과 알림 */
export const PUBLISHED = '공지를 게시했어요. 등록된 회원에게 알림이 갔어요.'

/** 게시의 응답을 받지 못했을 때의 안내. 목록과 공지 작성의 위쪽, 떠난 뒤의 결과 알림이 함께 쓴다. */
export const UNSURE = '올라갔는지 확인하지 못했어요. 목록에서 확인해 주세요.'
export const ifMissing = ({ form }: Kept) => `“${form.title}” 공지가 목록에 없으면 쓰던 내용으로 다시 게시할 수 있어요.`
/** 다른 글을 적는 공지 작성에서는 "쓰던 내용"이 지금 칸의 글로도 읽히므로 다르게 말한다. */
export const ifMissingElsewhere = ({ form }: Kept) => `“${form.title}” 공지가 목록에 없으면 그 목록에서 다시 열어 게시할 수 있어요.`
/** 확인하지 않고 다른 공지를 게시할 때 확인창에서 미리 알릴 말. 막지는 않는다. */
export const stillUnsure = ({ form }: Kept) => `“${form.title}” 공지가 올라갔는지 확인하지 못했어요`
/** 게시 버튼 곁의 한 줄에서는 긴 제목을 줄인다. 휴대폰의 고정된 줄이 화면을 덮지 않게 한다. */
export const stillUnsureLine = ({ form, ...kept }: Kept) =>
  stillUnsure({ ...kept, form: { ...form, title: firstLetters(form.title, 30) } })

/** 게시. noticeSchema를 지난 입력만 준다. 응답을 받지 못하면 누른 화면을 떠났어도 쓰던 글을 맡아 둔다. */
export function publish(centerId: string, form: NoticeForm): Command<AnnouncementResult> {
  const input = noticeInput(form)
  return {
    operation: 'publish_announcement',
    centerId,
    input,
    confirm: 'reread',
    rereads: ['notices'],
    lost: noticeKeeper(centerId, form, true),
    label: { name: trimEnds(form.title), done: PUBLISHED, unsure: UNSURE },
    send: (options, requestId) => publishAnnouncement({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}

export const SAVED = '공지를 저장했어요'
/** 수정의 응답을 받지 못했을 때의 안내. 상세와 목록의 위쪽, 떠난 뒤의 결과 알림이 함께 쓴다. */
export const SAVE_UNSURE = '저장됐는지 확인하지 못했어요. 지금 내용을 확인해 주세요.'

/**
 * 수정. 바꾸지 않은 값까지 셋을 모두 보낸다. 응답을 받지 못하면 고치던 글을 맡아 두고 공지를 다시 읽는다.
 * 떠난 화면의 거절은 공통 처리가 알리지 않으므로 답을 적어 두고, 끝나면 지운다. 끝날 때까지 기다리던 수정 화면이 읽는다.
 */
export function update(centerId: string, announcementId: string, form: NoticeForm): Command<AnnouncementResult> {
  const input = noticeInput(form)
  const refusal = { task: 'refused-update', announcementId } as const
  const keepRefused = noticeKeeper(centerId, form, false, refusal)
  return {
    operation: 'update_announcement',
    centerId,
    input: { announcementId, ...input },
    confirm: 'reread',
    rereads: ['notices', 'notice'],
    forget: () => {
      const refused = readNotice(centerId, refusal)
      if (refused) dropNotice(refused)
    },
    lost: noticeKeeper(centerId, form, true, { task: 'update', announcementId }),
    label: { name: trimEnds(form.title), done: SAVED, unsure: SAVE_UNSURE },
    send: async (options, requestId) => {
      const sdk = await updateAnnouncement({ ...options, path: { centerId, announcementId }, body: { ...input, requestId } })
      const reply = toReply(sdk, false)
      if (reply.kind === 'rejected') keepRefused(reply.code)
      return sdk
    },
  }
}

export const REMOVED = '공지를 삭제했어요'
/** 삭제의 응답을 받지 못했을 때의 안내 */
export const REMOVE_UNSURE = '삭제됐는지 확인하지 못했어요. 목록에서 확인해 주세요.'
export const ifLeft = ({ form }: Kept) => `“${form.title}” 공지가 남아 있으면 다시 삭제할 수 있어요.`

/** 삭제. 되돌릴 수 없다. 응답을 받지 못하면 목록에서 알릴 공지를 맡아 둔다. */
export function remove(centerId: string, notice: AnnouncementDetail): Command<AnnouncementResult> {
  const { announcementId, title } = notice
  const keep = noticeKeeper(centerId, noticeForm(notice), true, { task: 'delete', announcementId })
  return {
    operation: 'delete_announcement',
    centerId,
    input: { announcementId },
    confirm: 'reread',
    // 지워진 공지는 다시 읽지 않는다.
    rereads: ['notices'],
    forget: () => forgetNotice(centerId, announcementId),
    lost: () => {
      keep()
      // 떠났다가 이 공지를 다시 열어 둔 화면이 지워졌는지 안다.
      rereadQueries(centerId, ['notice'])
    },
    label: { name: trimEnds(title), done: REMOVED, unsure: REMOVE_UNSURE },
    send: (options, requestId) =>
      deleteAnnouncement({ ...options, path: { centerId, announcementId }, body: { requestId } }),
  }
}

/** 확인창에는 본문의 앞부분만 보인다. */
const SHOWN = 60

/** 앞의 max자. 빈 줄이 이어져도 길어지지 않게 줄바꿈은 빈칸 하나로 바꾼다. 이모지를 반으로 자르지 않는다. */
function firstLetters(text: string, max: number) {
  const letters = [...trimEnds(text).replaceAll(/\s+/g, ' ')]
  return letters.slice(0, max).join('') + (letters.length > max ? '…' : '')
}

export function noticeFacts(form: NoticeForm): Fact[] {
  return [
    { name: '제목', lines: [form.title] },
    { name: '고정', lines: [PINS.find(({ id }) => id === form.pin)!.name] },
    { name: '본문', lines: [firstLetters(form.body, SHOWN)] },
  ]
}

export const publishEffects = (form: NoticeForm) => ({
  title: '게시하면',
  lines: [
    '등록된 회원 모두에게 공지사항 등록 알림이 가요. 연결이 끊긴 회원에게는 가지 않아요.',
    '알림은 게시할 때 한 번만 가요. 나중에 고쳐도 다시 가지 않아요.',
    isPinned(form) ? '회원 앱 공지사항 탭의 맨 위에 바로 보여요.' : '회원 앱 공지사항 탭에 바로 보여요.',
  ],
})
