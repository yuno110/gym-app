import type { LoginFailure } from './session';

/** 숫자만 받아 010-0000-0000 꼴로 보인다. 자동 완성이 +82로 넣은 번호도 010으로 바꾼다. */
export function formatPhone(text: string): string {
  const digits = text.replace(/\D/g, '').replace(/^82(?=10)/, '0').slice(0, 11);
  return [digits.slice(0, 3), digits.slice(3, 7), digits.slice(7)].filter(Boolean).join('-');
}

/** 서버에 보내는 꼴 */
export function toPhoneNumber(phone: string): string {
  return phone.replaceAll('-', '');
}

/** 화면에 보이는 꼴의 번호를 다 넣었는지 */
export function isPhone(phone: string): boolean {
  return /^010-\d{4}-\d{4}$/.test(phone);
}

type Input = {
  phone: string;
  password: string;
  offline: boolean;
  /** 마지막 시도의 실패 */
  failure: LoginFailure | null;
  /** 429를 받은 뒤 다시 시도할 수 있을 때까지 남은 초 */
  waitSeconds: number;
  /** 로그인 화면으로 오게 된 이유 */
  notice?: 'gone' | 'not-allowed';
};

export type LoginView = {
  notice?: { kind: 'info' | 'warn'; title: string; description?: string };
  /** 있으면 로그인 버튼이 막히고 그 위에 보인다. */
  disabledReason?: string;
};

/** 로그인 화면의 안내와 버튼 상태. 글은 docs/member-app/copy.md의 F1-16~22, F1-26·27, F1-32·33, C-01~03이다. */
export function getLoginView(input: Input): LoginView {
  const { phone, password, offline, failure, waitSeconds } = input;
  if (offline) {
    return {
      notice: {
        kind: 'warn',
        title: '인터넷에 연결되어 있지 않아요',
        description: '연결되면 다시 시도해 주세요.',
      },
      disabledReason: '연결되면 로그인할 수 있어요',
    };
  }

  const isFilled = isPhone(phone) && password !== '';
  const disabledReason = isFilled ? undefined : '휴대폰 번호와 비밀번호를 입력해 주세요';

  if (failure?.kind === 'rejected' && failure.status === 429) {
    const title = '잠시 로그인할 수 없어요';
    if (failure.retryAfterSeconds === undefined) {
      const description = '요청이 많아 잠시 뒤에 다시 시도할 수 있어요.';
      return { notice: { kind: 'info', title, description }, disabledReason };
    }
    if (waitSeconds <= 0) return { disabledReason };

    const isLocked = failure.code === 'LOGIN_LOCKED';
    const wait =
      isLocked || waitSeconds > 60 ? `${Math.ceil(waitSeconds / 60)}분` : `${waitSeconds}초`;
    const description = isLocked
      ? `${wait} 뒤에 다시 시도할 수 있어요. 비밀번호가 기억나지 않으면 비밀번호 찾기를 이용해 주세요.`
      : `요청이 많아 ${wait} 뒤에 다시 시도할 수 있어요.`;
    return {
      notice: { kind: 'info', title, description },
      disabledReason: `${wait} 뒤에 로그인할 수 있어요`,
    };
  }

  return { notice: getNotice(failure, input.notice), disabledReason };
}

function getNotice(failure: LoginFailure | null, notice: Input['notice']): LoginView['notice'] {
  if (failure?.kind === 'rejected' && failure.code === 'INVALID_INPUT') {
    return {
      kind: 'warn',
      title: '휴대폰 번호 또는 비밀번호가 맞지 않아요',
      description: '확인한 뒤 다시 입력해 주세요.',
    };
  }
  if (failure) {
    return {
      kind: 'warn',
      title: '로그인하지 못했어요',
      description: '연결을 확인한 뒤 다시 시도해 주세요.',
    };
  }
  if (notice === 'gone') {
    return { kind: 'info', title: '이 폰의 로그인이 끝났어요', description: '다시 로그인해 주세요.' };
  }
  // 관리자 전용 계정이다. 이유는 밝히지 않는다.
  if (notice === 'not-allowed') return { kind: 'warn', title: '이 번호로는 로그인할 수 없어요' };
  return undefined;
}
