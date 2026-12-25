import { zodResolver } from '@hookform/resolvers/zod'
import { useState, type RefObject } from 'react'
import { useForm, useWatch, type DefaultValues, type Resolver } from 'react-hook-form'
import type { z } from 'zod'
import { recentWeek, type Period } from '@/forms/period'
import { useKoreanToday } from '@/lib/use-korean-today'

let starts = 0
/** 처음부터 읽는 조회 하나하나의 번호. 화면을 새로 열어도 겹치지 않는다. */
const newStart = () => (starts += 1)

/**
 * 기록을 고르는 조건과, 지금 아래에 보이는 것의 조건. 고른 것은 "기록 보기"를 눌러야 아래에 닿는다.
 * rest는 기간 말고 비워 둔 나머지 조건이다. 처음에는 오늘까지의 이레를 바로 보인다.
 */
export function useRecordSearch<T extends Period>(schema: z.ZodType<T, T>, rest: Omit<T, keyof Period>) {
  const today = useKoreanToday()
  const [shown, setShown] = useState(() => ({ ...recentWeek(today), ...rest }) as T)
  const [start, setStart] = useState(newStart)
  /** 보이는 조건을 고른 때의 오늘 */
  const [ranOn, setRanOn] = useState(today)
  const form = useForm<T>({
    resolver: zodResolver(schema) as Resolver<T>,
    defaultValues: shown as DefaultValues<T>,
    shouldFocusError: false,
  })
  const picked = useWatch({ control: form.control }) as T

  return {
    form,
    shown,
    start,
    edited: !isSame(picked, shown),
    /** 오늘까지 보던 중에 날짜가 바뀌었다. */
    isPast: ranOn === shown.to && today > shown.to,
    /** 이 조건으로 처음부터 읽는다. 보이던 것과 같은 조건이면 reread로 다시 읽는다. */
    show(next: T, reread: () => void) {
      setRanOn(today)
      if (isSame(next, shown)) return reread()
      setShown(next)
      setStart(newStart())
    },
    /** 자정을 넘긴 화면이 기간만 오늘까지로 대신 고친다. 누른 버튼이 사라지므로 초점을 제목에 둔다. */
    showToday(titleRef: RefObject<HTMLElement | null>) {
      const next = { ...shown, ...recentWeek(today) }
      titleRef.current?.focus()
      form.reset(next)
      form.clearErrors()
      setRanOn(today)
      setShown(next)
      setStart(newStart())
    },
  }
}

const isSame = <T extends object>(one: T, other: T) =>
  Object.keys(other).every((key) => one[key as keyof T] === other[key as keyof T])
