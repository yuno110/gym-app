import { createContext } from 'react'

/** 상단 바에서 상세의 뒤로 가기가 들어갈 자리. AppFrame이 주고 DetailBack이 쓴다. */
export const BackSlot = createContext<HTMLElement | null>(null)
