import { isRealDate } from '../dates/calendar';
import { checkPassword } from '../password/password-rules';
import { isPhone } from '../session/login-form';

export type Gender = 'female' | 'male';

/** 회원 정보 화면의 입력. 메모리에만 있다. */
export type SignupInfo = {
  phone: string;
  password: string;
  confirm: string;
  name: string;
  birthDate: string;
  gender: Gender | undefined;
};

export const emptyInfo: SignupInfo = {
  phone: '',
  password: '',
  confirm: '',
  name: '',
  birthDate: '',
  gender: undefined,
};

const MIN_AGE = 14;
/** 달력에서 고를 수 있는 가장 옛날 날. 서버에는 이런 제한이 없다. */
export const EARLIEST_BIRTH_DATE = '1900-01-01';
export const SIGNUP_TOO_YOUNG = '만 14세 미만은 가입할 수 없어요';

/** 숫자만 받아 2000-01-31 꼴로 보인다. */
export function formatBirthDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('-');
}

/**
 * 오늘 만 14세인 사람의 가장 늦은 생일. 이날까지 가입할 수 있다. 마지막 판정은 서버가 한다.
 * 2월 29일생은 평년 2월 28일에 만 14세가 되므로 그날은 29일까지다.
 */
export function latestBirthDate(today: string): string {
  const leapDay = `${Number(today.slice(0, 4)) - MIN_AGE}-02-29`;
  if (today.endsWith('02-28') && isRealDate(leapDay)) return leapDay;
  const date = `${Number(today.slice(0, 4)) - MIN_AGE}${today.slice(4)}`;
  return isRealDate(date) ? date : date.replace('02-29', '02-28');
}

/** 서버(DB의 날짜 + 14년)와 같게, 2월 29일생은 평년에 2월 28일부터 만 14세다. */
function isOldEnough(birthDate: string, today: string): boolean {
  const birthday = `${Number(birthDate.slice(0, 4)) + MIN_AGE}${birthDate.slice(4)}`;
  return (isRealDate(birthday) ? birthday : birthday.replace('02-29', '02-28')) <= today;
}

/** 실명, 생년월일, 성별. 가입과 프로필 수정이 함께 쓴다. */
export type PersonalInfo = Pick<SignupInfo, 'name' | 'birthDate' | 'gender'>;

export type InfoErrors = { name?: string; birthDate?: string };

/**
 * 실명, 생년월일, 성별의 검사. tooYoung은 만 14세 미만일 때의 글이다.
 * hasProblem은 잘못 채운 칸이 있는지고, isFilled는 빈칸 없이 채웠는지다.
 */
export function checkPersonal(
  { name, birthDate, gender }: PersonalInfo,
  today: string,
  tooYoung: string,
) {
  const errors: InfoErrors = {};
  if (name.trim() === '') errors.name = '실명을 입력해 주세요';
  if (birthDate.length === 10) {
    if (!isRealDate(birthDate)) errors.birthDate = '생년월일을 다시 확인해 주세요';
    else if (!isOldEnough(birthDate, today)) errors.birthDate = tooYoung;
  }
  return {
    errors,
    hasProblem: errors.birthDate !== undefined || (name !== '' && errors.name !== undefined),
    isFilled: name !== '' && birthDate.length === 10 && gender !== undefined,
  };
}

/** 버튼이 막힌 까닭. 잘못 채운 칸이 먼저고, 아직 채우지 않은 칸은 그다음이다. */
export function getFormReason({ hasProblem, isFilled }: { hasProblem: boolean; isFilled: boolean }) {
  if (hasProblem) return '표시된 항목을 고쳐 주세요';
  return isFilled ? undefined : '모든 항목을 입력해 주세요';
}

/** 항목별 검사. 글은 docs/member-app/copy.md의 F2-07~10을 따른다. today는 한국 날짜다. */
export function checkInfo(info: SignupInfo, today: string) {
  const { phone, password, confirm } = info;
  const personal = checkPersonal(info, today, SIGNUP_TOO_YOUNG);
  const disabledReason = getFormReason({
    hasProblem: checkPassword(password, confirm).hasProblem || personal.hasProblem,
    isFilled: isPhone(phone) && password !== '' && confirm !== '' && personal.isFilled,
  });
  return { errors: personal.errors, disabledReason };
}
