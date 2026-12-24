import { createInputKeeper } from '@/forms/input-keeper'
import type { PassForm } from './pass-form'

// 등록이 거절돼 권한을 다시 확인하는 동안 화면이 내려간다. 적던 값을 그 회원의 등록 화면으로 돌아올 때까지 맡아 둔다.
// 회원의 이름과 번호는 넣지 않는다.

const keeper = createInputKeeper<PassForm>('pass_manage')

const nameOf = (centerId: string, centerMemberId: string) => JSON.stringify([centerId, centerMemberId])

/** 적던 값을 맡긴다. restartEntry를 부르기 바로 전에 부른다. */
export const keepPassForm = (centerId: string, centerMemberId: string, form: PassForm) =>
  keeper.keep(nameOf(centerId, centerMemberId), form)

/** 이 회원에게 적던 값. 화면이 열린 뒤 dropPassForm으로 비운다. */
export const readPassForm = (centerId: string, centerMemberId: string): PassForm | undefined =>
  keeper.read(nameOf(centerId, centerMemberId)) ?? undefined

export const dropPassForm = () => keeper.drop()
