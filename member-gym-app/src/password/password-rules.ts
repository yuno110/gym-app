/** 서버가 특수문자로 인정하는 글자. backend의 PasswordPolicy.SPECIALS와 같다. */
const SPECIALS = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~';

const MATCH = '비밀번호 일치';

/** 서버가 받는 가장 긴 비밀번호(UTF-8 바이트). 영문은 72자, 한글은 24자다. PasswordPolicy와 같다. */
const MAX_BYTES = 72;

export type PasswordErrors = { password?: string; confirm?: string };

/** 비밀번호 조건과 오류를 판정한다. 비밀번호를 정하는 화면이 함께 쓴다. 글은 copy.md의 F2-07, F2-32다. */
export function checkPassword(password: string, confirm: string) {
  const letters = Array.from(password);
  const rules = [
    { label: '8자 이상', ok: letters.length >= 8 },
    { label: '영문 대문자', ok: /[A-Z]/.test(password) },
    { label: '영문 소문자', ok: /[a-z]/.test(password) },
    { label: '숫자', ok: /[0-9]/.test(password) },
    { label: '특수문자', ok: letters.some((letter) => SPECIALS.includes(letter)) },
    { label: MATCH, ok: password !== '' && password === confirm },
  ];
  const errors: PasswordErrors = {};
  if (new TextEncoder().encode(password).length > MAX_BYTES) {
    errors.password = '비밀번호가 너무 길어요';
  }
  if (confirm !== '' && confirm !== password) errors.confirm = '비밀번호가 일치하지 않아요';

  const isWeak = password !== '' && rules.some((rule) => !rule.ok && rule.label !== MATCH);
  const hasProblem = isWeak || errors.password !== undefined || errors.confirm !== undefined;
  return { rules, errors, hasProblem };
}
