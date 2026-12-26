import { createContext } from 'react'

/** 이 자리의 제목이 놓이는 단계. SplitView가 목록과 나란히 보이는 상세에만 2를 준다. */
export const TitleLevel = createContext<1 | 2>(1)
