import { dropRefusedInput, keepRefusedInput, readRefusedInput } from '@/forms/refused-input'
import type { ClassEditForm, EditFill } from './class-patch'

// 수정이 거절돼 권한을 다시 확인하는 동안 고치던 칸을 그 수업의 수정 화면으로 돌아올 때까지 맡아 둔다.

/** 고치던 칸과, 종료를 직접 고쳤는지 */
export type KeptChanges = Pick<EditFill, 'endTyped'> & { changes: Partial<ClassEditForm> }

const screenOf = (classId: string) => `classes/${classId}`

/** 고치던 칸을 맡긴다. restartEntry를 부르기 바로 전에 부른다. */
export const keepClassChanges = (centerId: string, classId: string, kept: KeptChanges) =>
  keepRefusedInput(centerId, screenOf(classId), kept)

/** 이 수업에서 고치던 칸. 화면이 열린 뒤 dropClassChanges로 비운다. */
export const readClassChanges = (centerId: string, classId: string) =>
  readRefusedInput(centerId, screenOf(classId)) as KeptChanges | undefined

export const dropClassChanges = dropRefusedInput
