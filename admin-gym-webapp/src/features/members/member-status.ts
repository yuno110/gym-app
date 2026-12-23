import type { MemberStatus } from './member-search'

/** 목록과 상세의 상태 표시. 고르는 칸과 달리 탈퇴는 "탈퇴 회원"이다. */
export const STATUS_CHIP = {
  active: { tone: 'accent', label: '등록됨' },
  disconnected: { tone: 'line', label: '연결 끊김' },
  withdrawn: { tone: 'plain', label: '탈퇴 회원' },
} as const satisfies Record<MemberStatus, { tone: string; label: string }>
