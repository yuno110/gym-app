import { useEffect, useRef, useState, type RefObject } from 'react'
import { endsMidSyllable, TYPING_PAUSE_MS } from '@/lib/typing'

/** 검색 칸의 상태. SearchField에 그대로 넘긴다. */
export type Search = {
  inputRef: RefObject<HTMLInputElement | null>
  value: string
  /** composing이면 글자를 아직 조합하는 중이다. 조합이 끝나면 false로 한 번 더 부른다. */
  onChange: (value: string, composing: boolean) => void
}

/**
 * 받은 배열 안에서만 찾는다. 앞뒤 공백과 영문 대소문자는 가리지 않는다.
 * 한글을 조합하는 중에 결과가 없으면 앞의 결과를 두었다가, 완성된 글자에서 0.3초 멈추거나 조합이 끝나면 없다고 한다.
 * "새벽"을 적는 사이의 "샙"에서 깜빡이지 않고, 끝 글자가 낱자음이나 낱모음이면 멈춰도 앞의 결과를 둔다.
 *
 *   const { found, search, clearSearch } = useListSearch(centers, ({ name, address }) => `${name} ${address}`)
 */
export function useListSearch<T>(items: T[] | undefined, textOf: (item: T) => string) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  const [composing, setComposing] = useState(false)
  /** 조합하는 중에 0.3초 멈췄다. */
  const [paused, setPaused] = useState(false)
  /** 앞서 보이던 결과의 글자. 조합하는 글자의 결과가 없을 때 쓴다. */
  const [before, setBefore] = useState('')

  useEffect(() => {
    if (!composing || paused) return
    const timer = setTimeout(() => setPaused(true), TYPING_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [value, composing, paused])

  function find(text: string) {
    const wanted = text.trim().toLowerCase()
    return items?.filter((item) => textOf(item).toLowerCase().includes(wanted))
  }

  // 그릴 때마다 정한다. 조합하는 중에 목록이 새로 와도 그 목록으로 다시 본다.
  const midway = composing && (!paused || endsMidSyllable(value))
  const shown = !midway || find(value)?.length ? value : before

  function onChange(next: string, isComposing: boolean) {
    setBefore(shown)
    setValue(next)
    setComposing(isComposing)
    setPaused(false)
  }

  /** 검색어를 지우고 칸에 초점을 둔다. */
  function clearSearch() {
    onChange('', false)
    inputRef.current?.focus()
  }

  const search: Search = { inputRef, value, onChange }
  // 아직 읽지 못했으면 found가 undefined다.
  return { found: find(shown), search, clearSearch }
}
