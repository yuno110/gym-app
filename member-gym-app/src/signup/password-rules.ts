/** 서버가 특수문자로 인정하는 글자. backend의 PasswordPolicy.SPECIALS와 같다. */
const SPECIALS = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~';

export const MATCH = '비밀번호 일치';

/** 비밀번호 조건을 하나씩 판정한다. 비밀번호를 정하는 화면이 함께 쓴다. */
export function checkPassword(password: string, confirm: string) {
  const letters = Array.from(password);
  return [
    { label: '8자 이상', ok: letters.length >= 8 },
    { label: '영문 대문자', ok: /[A-Z]/.test(password) },
    { label: '영문 소문자', ok: /[a-z]/.test(password) },
    { label: '숫자', ok: /[0-9]/.test(password) },
    { label: '특수문자', ok: letters.some((letter) => SPECIALS.includes(letter)) },
    { label: MATCH, ok: password !== '' && password === confirm },
  ];
}
