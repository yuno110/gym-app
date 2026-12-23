import { isRealDate } from '../dates/calendar';
import { waitLabel } from '../dates/wait';
import { limitedNotice } from '../otp/otp-view';
import { checkPassword, MATCH } from './password-rules';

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

/** 숫자만 받아 2000-01-31 꼴로 보인다. */
export function formatBirthDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('-');
}

/** 오늘 만 14세가 되는 사람의 생일. 이날까지 가입할 수 있다. 마지막 판정은 서버가 한다. */
export function latestBirthDate(today: string): string {
  const date = `${Number(today.slice(0, 4)) - MIN_AGE}${today.slice(4)}`;
  return isRealDate(date) ? date : date.replace('02-29', '02-28');
}

/** 서버(DB의 날짜 + 14년)와 같게, 2월 29일생은 평년에 2월 28일부터 만 14세다. */
function isOldEnough(birthDate: string, today: string): boolean {
  const birthday = `${Number(birthDate.slice(0, 4)) + MIN_AGE}${birthDate.slice(4)}`;
  return (isRealDate(birthday) ? birthday : birthday.replace('02-29', '02-28')) <= today;
}

export type InfoErrors = { confirm?: string; name?: string; birthDate?: string };

/** 항목별 검사. 글은 docs/member-app/copy.md의 F2-07~10을 따른다. today는 한국 날짜다. */
export function checkInfo(info: SignupInfo, today: string) {
  const { phone, password, confirm, name, birthDate, gender } = info;
  const rules = checkPassword(password, confirm);
  const errors: InfoErrors = {};
  if (confirm !== '' && confirm !== password) errors.confirm = '비밀번호가 일치하지 않아요';
  if (name.trim() === '') errors.name = '실명을 입력해 주세요';
  if (birthDate.length === 10) {
    if (!isRealDate(birthDate)) errors.birthDate = '생년월일을 다시 확인해 주세요';
    else if (!isOldEnough(birthDate, today)) errors.birthDate = '만 14세 미만은 가입할 수 없어요';
  }

  const isFilled =
    /^010-\d{4}-\d{4}$/.test(phone) &&
    password !== '' &&
    confirm !== '' &&
    name !== '' &&
    birthDate.length === 10 &&
    gender !== undefined;
  // 잘못 채운 칸이 먼저고, 아직 채우지 않은 칸은 그다음이다.
  const isWeak = password !== '' && rules.some((rule) => !rule.ok && rule.label !== MATCH);
  const hasProblem = isWeak || errors.confirm || errors.birthDate || (name !== '' && errors.name);
  const disabledReason = hasProblem
    ? '표시된 항목을 고쳐 주세요'
    : isFilled
      ? undefined
      : '모든 항목을 입력해 주세요';
  return { rules, errors, disabledReason };
}

type RequestInput = {
  formReason?: string;
  offline: boolean;
  /** 발송 제한(429)이 풀릴 때까지 남은 초. 제한이 없으면 0이다. */
  limitedSeconds: number;
  /** 01이나 A1에 실패했다. */
  failed: boolean;
  /** 01이 이미 가입된 번호라고 했다. */
  registered: boolean;
};

export type RequestView = {
  notice?: { kind: 'info' | 'warn'; title: string; description?: string };
  disabledReason?: string;
};

/** 인증번호 받기 버튼과 그 결과 안내 */
export function getRequestView(input: RequestInput): RequestView {
  if (input.registered) {
    const description = '이 번호로 로그인해 주세요.';
    return { notice: { kind: 'info', title: '이미 가입된 번호예요', description } };
  }
  if (input.offline) {
    return {
      notice: {
        kind: 'warn',
        title: '인터넷에 연결되어 있지 않아요',
        description: '연결되면 다시 시도해 주세요.',
      },
      disabledReason: '연결되면 인증번호를 받을 수 있어요',
    };
  }
  if (input.limitedSeconds > 0) {
    const wait = waitLabel(input.limitedSeconds);
    return {
      notice: limitedNotice(wait),
      disabledReason: `${wait} 뒤에 인증번호를 받을 수 있어요`,
    };
  }
  return {
    notice: input.failed
      ? {
          kind: 'warn',
          title: '번호를 확인하지 못했어요',
          description: '연결을 확인한 뒤 다시 시도해 주세요.',
        }
      : undefined,
    disabledReason: input.formReason,
  };
}
