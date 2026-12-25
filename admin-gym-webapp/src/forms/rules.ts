import { isLoginId, normalizeLoginId } from '@/lib/login-id'
import { countChars, trimEnds } from '@/lib/text'

// 칸마다의 검사. 맞으면 undefined, 틀리면 칸 아래와 위쪽 요약에 보일 말이다.
// 화면의 규칙은 *-form.ts의 zod 스키마에 두고, 그 안에서 이 함수들을 부른다.
//
//   z.object({ name: z.string(), days: z.string() }).superRefine((form, context) => {
//     addProblem(context, 'name', textProblem(form.name, { label: '수강권 이름', max: 100, empty: '수강권 이름을 입력해 주세요.' }))
//     addProblem(context, 'days', numberProblem(form.days, { label: '홀딩 가능 일수', empty: '홀딩 가능 일수를 입력해 주세요.' }))
//   })

type Problem = string | undefined

/** 서버의 정수가 담는 가장 큰 수(int32) */
const LARGEST = 2_147_483_647
/** 날짜 칸이 받는 마지막 날짜. 이보다 크면 연도가 다섯 자리다. */
export const LAST_DATE = '9999-12-31'
/** 날짜 칸이 받는 첫 날짜. 연도를 27로만 치면 브라우저가 0027년으로 준다. 서버는 받지만 잘못 친 것이다. */
export const FIRST_DATE = '2000-01-01'

const withComma = (value: number) => value.toLocaleString('ko-KR')

/** 이름 뒤의 은·는. 받침이 있으면 은이다. */
const topic = (label: string) => label + ((label.charCodeAt(label.length - 1) - 0xac00) % 28 ? '은' : '는')

/** 글자 칸이 넘쳤을 때의 말. 칸도 적는 동안 바로 보인다. */
export const tooLong = (label: string, max: number) => `${topic(label)} ${withComma(max)}자까지 적을 수 있어요.`

/** empty를 주지 않으면 비워도 된다. 공백뿐이면 빈 것이다. trims면 앞뒤 공백을 빼고 보내는 칸이라 뺀 글자로 센다. */
export function textProblem(
  value: string,
  { label, max, empty, trims }: { label: string; max: number; empty?: string; trims?: boolean },
): Problem {
  if (!trimEnds(value)) {
    if (empty) return empty
  }
  return countChars(trims ? trimEnds(value) : value) > max ? tooLong(label, max) : undefined
}

/** empty를 주지 않으면 비워도 된다. 맞으면 toInteger로 바꿔 보낸다. */
export function numberProblem(
  value: string,
  { label, min = 0, empty }: { label: string; min?: number; empty?: string },
): Problem {
  const text = trimEnds(value)
  if (!text) return empty
  if (!/^[0-9]+$/.test(text) || Number(text) < min) return `${topic(label)} ${min} 이상의 숫자로 입력해 주세요.`
  return Number(text) > LARGEST ? `${topic(label)} ${withComma(LARGEST)} 이하의 숫자로 입력해 주세요.` : undefined
}

/** 숫자 칸의 글자를 보낼 정수로 바꾼다. numberProblem을 지난 글자만 준다. */
export const toInteger = (value: string) => Number(trimEnds(value))

export function dateProblem(value: string, { empty, last = LAST_DATE }: { empty: string; last?: string }): Problem {
  if (!value) return empty
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > last) return `${last}까지의 날짜로 골라 주세요.`
  return value < FIRST_DATE ? '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.' : undefined
}

/** 새 직원 계정의 아이디. 다듬은 글자로 본다. taken은 서버가 이미 쓴다고 답한 아이디다. */
export function loginIdProblem(value: string, taken: string | null): Problem {
  const loginId = normalizeLoginId(value)
  if (!loginId) return '아이디를 입력해 주세요.'
  if (!isLoginId(loginId)) return '아이디는 영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자까지 적을 수 있어요.'
  return loginId === taken ? LOGIN_ID_TAKEN : undefined
}
export const LOGIN_ID_TAKEN = '이미 쓰는 아이디예요. 다른 아이디를 입력해 주세요.'

/** 틀린 칸을 zod의 결과에 더한다. */
export function addProblem(
  context: { addIssue: (issue: { code: 'custom'; path: string[]; message: string }) => void },
  field: string,
  problem: Problem,
) {
  if (problem) context.addIssue({ code: 'custom', path: [field], message: problem })
}
