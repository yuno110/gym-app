// 서버의 PasswordPolicy와 같은 목록이다. 다르면 화면은 통과하고 서버가 거절한다.
const SPECIALS = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~'
const MIN_LENGTH = 8
const MAX_UTF8_BYTES = 72

/** 새 비밀번호가 어긋난 규칙. 맞으면 null이다. 로그인할 때는 검사하지 않는다. */
export function passwordProblem(value: string): 'too-long' | 'weak' | null {
  if (new TextEncoder().encode(value).length > MAX_UTF8_BYTES) return 'too-long'
  const characters = [...value]
  const strong =
    characters.length >= MIN_LENGTH &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /[0-9]/.test(value) &&
    characters.some((character) => SPECIALS.includes(character))
  return strong ? null : 'weak'
}
