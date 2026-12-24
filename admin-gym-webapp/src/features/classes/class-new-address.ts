import { isPickable } from './schedule-address'

/** 수업 개설이 주소로 받는 것. copy는 복사할 수업, template은 단계 5의 템플릿, type은 방금 만든 종류의 ID다. */
export type ClassNewAddress = Record<'date' | 'copy' | 'template' | 'type', string | null>

/** 서버의 ID는 UUID다. 그보다 길거나 다른 글자가 있으면 ID가 아니다. */
const isId = (value: string) => /^[\w-]{1,36}$/.test(value)

/** 형식이 틀린 값은 버린다. */
export function readClassNewAddress(params: URLSearchParams): ClassNewAddress {
  const read = (name: keyof ClassNewAddress, isRight: (value: string) => boolean) => {
    const value = params.get(name)
    return value !== null && isRight(value) ? value : null
  }
  return { date: read('date', isPickable), copy: read('copy', isId), template: read('template', isId), type: read('type', isId) }
}

/** 값이 있는 것만 적는다: date=2027-01-15&copy=… */
export function classNewSearch(address: Partial<ClassNewAddress>): string {
  return new URLSearchParams(Object.entries(address).flatMap(([name, value]) => (value ? [[name, value]] : []))).toString()
}
