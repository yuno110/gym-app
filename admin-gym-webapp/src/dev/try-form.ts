import { z } from 'zod'
import {
  cancelClass,
  createClassType,
  issuePass,
  revokePass,
  setAttendance,
  updateAnnouncement,
  updateClass,
} from '../../../contracts/generated/admin/sdk.gen.js'
import type {
  AnnouncementResult,
  BookingResult,
  ClassResult,
  ClassTypeResult,
  PassResult,
} from '../../../contracts/generated/admin/types.gen.js'
import type { Command } from '@/command/run-command'
import { addProblem, dateProblem, numberProblem, textProblem, toInteger } from '@/forms/rules'
import { trimEnds } from '@/lib/text'

// 시험용 화면의 검사와 변경. 진짜 화면도 이 모양으로 *-form.ts에 둔다.

/** 끝났을 때의 결과 알림. 바로 끝났을 때와 나중에 알았을 때 같은 문구를 쓴다. */
export const DONE = {
  issue: '수강권을 등록했어요. 회원에게 알림이 가요.',
  revoke: '수강권을 회수했어요',
  createType: '수업 종류를 만들었어요',
  saveClass: '수업을 수정했어요',
  closeClass: '수업을 폐강했어요',
  attendance: '출석을 저장했어요',
  saveNews: '공지를 수정했어요',
}

export const EMPTY = {
  name: '',
  memo: '',
  kind: '',
  startsOn: '',
  endsOn: '',
  startTime: '',
  totalUses: '',
  cancelLimit: '',
  noCancelLimit: false,
  room: '',
  classTypeIds: [] as string[],
}

export type TryForm = typeof EMPTY

export const trySchema = z
  .object({
    name: z.string(),
    memo: z.string(),
    kind: z.string(),
    startsOn: z.string(),
    endsOn: z.string(),
    startTime: z.string(),
    totalUses: z.string(),
    cancelLimit: z.string(),
    noCancelLimit: z.boolean(),
    room: z.string(),
    classTypeIds: z.array(z.string()),
  })
  .superRefine((form, context) => {
    const add = (field: keyof TryForm, problem: string | undefined) => addProblem(context, field, problem)
    add('name', textProblem(form.name, { label: '수강권 이름', max: 100, empty: '수강권 이름을 입력해 주세요.' }))
    add('memo', textProblem(form.memo, { label: '설명', max: 2000 }))
    if (!form.kind) add('kind', '횟수제와 기간제 중에 골라 주세요.')
    add('startsOn', dateProblem(form.startsOn, { empty: '시작일을 골라 주세요.' }))
    add(
      'endsOn',
      dateProblem(form.endsOn, { empty: '종료일을 골라 주세요.' }) ??
        (form.endsOn < form.startsOn ? '종료일은 시작일과 같거나 뒤여야 해요.' : undefined),
    )
    if (!form.startTime) add('startTime', '시작 시각을 골라 주세요.')
    if (form.kind !== 'unlimited') {
      add('totalUses', numberProblem(form.totalUses, { label: '전체 횟수', empty: '전체 횟수를 입력해 주세요.' }))
    }
    if (!form.noCancelLimit) {
      const empty = '횟수를 입력하거나 제한 없음을 골라 주세요.'
      add('cancelLimit', numberProblem(form.cancelLimit, { label: '취소 가능 횟수', empty }))
    }
    if (!form.room) add('room', '수업 종류를 골라 주세요.')
    if (form.classTypeIds.length === 0) add('classTypeIds', '수업 종류를 하나 이상 골라 주세요.')
  }) satisfies z.ZodType<TryForm>

export function issue(centerId: string, centerMemberId: string, form: TryForm): Command<PassResult> {
  const common = {
    centerMemberId,
    name: form.name,
    startsOn: form.startsOn,
    endsOn: form.endsOn,
    cancelLimit: form.noCancelLimit ? null : toInteger(form.cancelLimit),
    holdDaysLimit: 0,
    holdCountLimit: 0,
    classTypeIds: form.classTypeIds,
  }
  const input =
    form.kind === 'count'
      ? { ...common, kind: 'count' as const, totalUses: toInteger(form.totalUses) }
      : { ...common, kind: 'unlimited' as const, totalUses: null }
  return {
    operation: 'issue_pass',
    centerId,
    input,
    confirm: 'x8',
    rereads: ['member'],
    label: { name: form.name, done: DONE.issue },
    send: (options, requestId) => issuePass({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}

export function revoke(centerId: string, passId: string, reason: string): Command<PassResult> {
  const why = reason ? { reason } : {}
  return {
    operation: 'revoke_pass',
    centerId,
    input: { passId, ...why },
    confirm: 'x8',
    rereads: ['member'],
    label: { name: passId, done: DONE.revoke },
    send: (options, requestId) => revokePass({ ...options, path: { centerId, passId }, body: { ...why, requestId } }),
  }
}

export function createType(centerId: string, name: string): Command<ClassTypeResult> {
  const input = { name: trimEnds(name) }
  return {
    operation: 'create_class_type',
    centerId,
    input,
    confirm: 'x8',
    rereads: ['classTypes'],
    label: { name: input.name, done: DONE.createType },
    send: (options, requestId) => createClassType({ ...options, path: { centerId }, body: { ...input, requestId } }),
  }
}

export function saveClass(centerId: string, classId: string, instructorName: string): Command<ClassResult> {
  return {
    operation: 'update_class',
    centerId,
    input: { classId, instructorName },
    confirm: 'x8',
    rereads: ['classes', 'class'],
    label: { name: classId, done: DONE.saveClass },
    send: (options, requestId) =>
      updateClass({ ...options, path: { centerId, classId }, body: { instructorName, requestId } }),
  }
}

export function closeClass(centerId: string, classId: string): Command<ClassResult> {
  return {
    operation: 'cancel_class',
    centerId,
    input: { classId },
    confirm: 'x8',
    rereads: ['classes', 'class'],
    label: { name: classId, done: DONE.closeClass },
    send: (options, requestId) => cancelClass({ ...options, path: { centerId, classId }, body: { requestId } }),
  }
}

export function checkAttendance(
  centerId: string,
  bookingId: string,
  attendance: 'present' | 'absent',
): Command<BookingResult> {
  return {
    operation: 'set_attendance',
    centerId,
    input: { bookingId, attendance },
    confirm: 'x8',
    rereads: ['classRoster'],
    label: { name: bookingId, done: DONE.attendance },
    send: (options, requestId) =>
      setAttendance({ ...options, path: { centerId, bookingId }, body: { attendance, requestId } }),
  }
}

export function saveNews(centerId: string, announcementId: string): Command<AnnouncementResult> {
  const input = { title: '휴관 안내', body: '', isPinned: false }
  return {
    operation: 'update_announcement',
    centerId,
    input: { announcementId, ...input },
    confirm: 'reread',
    rereads: [],
    label: { name: input.title, done: DONE.saveNews },
    send: (options, requestId) =>
      updateAnnouncement({ ...options, path: { centerId, announcementId }, body: { ...input, requestId } }),
  }
}
