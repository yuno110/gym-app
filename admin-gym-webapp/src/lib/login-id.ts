/** 서버와 같게 다듬는다. 앞뒤 공백을 빼고 영문 대문자를 소문자로 바꾼다. */
export function normalizeLoginId(value: string): string {
  return value.trim().replace(/[A-Z]/g, (letter) => letter.toLowerCase())
}

/** 다듬은 아이디가 규칙에 맞는지 본다. */
export function isLoginId(value: string): boolean {
  return /^[a-z0-9._-]{4,30}$/.test(value)
}
