import { useEffect, useRef, useState } from 'react'
import type { MemberList, MemberQueryBody } from '../../../../contracts/generated/admin/types.gen.js'
import { endsMidSyllable, TYPING_PAUSE_MS } from '@/lib/typing'
import type { Search } from '@/ui/use-list-search'

export type MemberStatus = MemberList[number]['status']

/** 고르는 칸의 이름과 차례 */
export const STATUS_OPTIONS: readonly (readonly [MemberStatus, string])[] = [
  ['active', '등록됨'],
  ['disconnected', '연결 끊김'],
  ['withdrawn', '탈퇴'],
]

/** 칸에 적힌 그대로의 값 */
export type MemberSearch = { name: string; phone: string; statuses: MemberStatus[] }

export const FIRST_SEARCH: MemberSearch = { name: '', phone: '', statuses: ['active'] }

type Texts = Pick<MemberSearch, 'name' | 'phone'>

const isPhone = (value: string) => /^[-\s\d]*$/.test(value)

/**
 * 휴대폰의 한 칸에 적은 값. 숫자, 하이픈, 공백뿐이면 번호이고 아니면 이름이다.
 * before는 고치기 전의 두 값이다. 넓은 화면에서 둘 다 적고 폭을 줄였으면(toOneField) 고친 쪽만 바꾼다.
 */
export function fromOneField(value: string, before: Texts): Texts {
  if (isPhone(value)) return { name: '', phone: value }
  const { name, phone } = before
  if (name && phone) {
    const last = value.slice(name.length + 1)
    if (value.startsWith(`${name} `) && isPhone(last) && /\d/.test(last)) return { name, phone: last }
    if (value.endsWith(` ${phone}`)) return { name: value.slice(0, -phone.length - 1), phone }
  }
  return { name: value, phone: '' }
}

/** 한 칸에 보일 값. 넓은 화면에서 둘 다 적고 폭을 줄였으면 숨은 조건이 없게 둘을 잇는다. */
export const toOneField = ({ name, phone }: Texts) => [name, phone].filter(Boolean).join(' ')

/** 보낼 본문. 보낼 수 없는 조건이면 body가 null이다. */
export function queryOf({ name, phone, statuses }: MemberSearch) {
  const trimmed = name.trim()
  const phoneDigits = phone.replace(/[-\s]/g, '')
  const noStatus = statuses.length === 0
  const badDigits = !/^\d{0,12}$/.test(phoneDigits)
  const body: MemberQueryBody | null =
    noStatus || badDigits
      ? null
      : {
          ...(trimmed && { name: trimmed }),
          ...(phoneDigits && { phoneDigits }),
          // 셋을 모두 고르면 전체이므로 키를 뺀다. 차례를 맞춰 같은 조건이 같은 조회가 되게 한다.
          ...(statuses.length < STATUS_OPTIONS.length && {
            statuses: STATUS_OPTIONS.map(([status]) => status).filter((status) => statuses.includes(status)),
          }),
        }
  return { body, noStatus, badDigits }
}

/** 빈 결과가 "등록된 회원이 아직 없음"인지. 찾는 말이 있거나 등록됨을 뺐으면 조건에 맞는 회원이 없는 것이다. */
export const looksForAllActive = ({ name, phoneDigits, statuses }: MemberQueryBody) =>
  !name && !phoneDigits && (!statuses || statuses.includes('active'))

/**
 * 서버에 묻는 회원 검색의 칸과 조건. typed는 칸에 보이는 값, sent는 조회에 쓰는 값이다.
 * 한글을 조합하는 중에도 멈추면 보낸다. 검색어는 이 상태와 조회 키에만 있고 화면을 떠나면 사라진다.
 */
export function useMemberSearch() {
  const [typed, setTyped] = useState(FIRST_SEARCH)
  const [sent, setSent] = useState(FIRST_SEARCH)
  const [composing, setComposing] = useState(false)
  /** 아직 적으려던 말이 아니다. 조합을 끝내고 0.3초 멈출 때까지 이어져, 다음 글자로 넘어가는 사이에 화면이 깜빡이지 않는다. */
  const [midway, setMidway] = useState(false)
  const [nameRef, phoneRef, oneRef] = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)]

  useEffect(() => {
    // 조합하는 글자로는 번호가 틀렸다고 하지 않는다. 조합이 끝나면 change가 알린다.
    if (typed === sent || (composing && !queryOf(typed).body)) return
    const timer = setTimeout(() => {
      setSent(typed)
      setMidway(composing)
    }, TYPING_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [typed, sent, composing])

  function change(patch: Partial<MemberSearch>, isComposing = false) {
    const next = { ...typed, ...patch }
    setTyped(next)
    setComposing(isComposing)
    if (isComposing) {
      setMidway(true)
    } else if (!queryOf(next).body) {
      // 보낼 수 없는 조건은 기다리지 않고 바로 알린다.
      setSent(next)
      setMidway(false)
    }
  }

  function toggleStatus(status: MemberStatus) {
    const { statuses } = typed
    change({ statuses: statuses.includes(status) ? statuses.filter((it) => it !== status) : [...statuses, status] })
  }

  /** 이름과 번호를 지우고 바로 다시 읽는다. 고른 상태는 둔다. */
  function clearText() {
    const next = { ...typed, name: '', phone: '' }
    setTyped(next)
    setSent(next)
    setComposing(false)
    setMidway(false)
    // 보이지 않는 칸은 초점을 받지 않는다. 폭에 맞는 칸이 받는다.
    nameRef.current?.focus()
    oneRef.current?.focus()
  }

  const name: Search = { inputRef: nameRef, value: typed.name, onChange: (value, now) => change({ name: value }, now) }
  const phone: Search = { inputRef: phoneRef, value: typed.phone, onChange: (value, now) => change({ phone: value }, now) }
  const one: Search = { inputRef: oneRef, value: toOneField(typed), onChange: (value, now) => change(fromOneField(value, typed), now) }
  return {
    fields: { name, phone, one },
    statuses: typed.statuses,
    query: queryOf(sent),
    midway,
    /** 0명이어도 아직 없다고 하지 않는다. 멈춘 뒤 더 적었거나, 끝 글자가 낱자음이나 낱모음이다. */
    holdsEmpty: midway && (typed !== sent || endsMidSyllable(sent.name)),
    toggleStatus,
    clearText,
  }
}
