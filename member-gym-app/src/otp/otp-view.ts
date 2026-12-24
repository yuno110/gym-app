import { waitLabel } from '../dates/wait';

/** 서버의 값과 같다(docs/foundation/01-tech-stack.md 9장). 유효 시간은 화면에 세어 보이지 않는다. */
export const OTP_VALID_SECONDS = 180;
export const OTP_RESEND_SECONDS = 60;

/** 마지막 인증번호가 왜 통하지 않았는지. used: 이미 쓰였을 수 있거나 시도 횟수를 넘음 */
export type OtpProblem = 'wrong' | 'expired' | 'used';

type Input = {
  code: string;
  offline: boolean;
  problem: OtpProblem | null;
  /** 앱이 잰 유효 시간이 끝났다. */
  expired: boolean;
  /** 다시 받을 수 있을 때까지 남은 초 */
  waitSeconds: number;
  /** 기다리는 까닭이 발송 제한(429)이다. */
  limited: boolean;
  /** 다시 받기의 답을 잃었다. */
  resendLost: boolean;
  /** 인증한 지 10분이 지나 새로 인증해야 한다. 아직 새 번호를 받지 않았다. */
  reauth: boolean;
};

export type OtpView = {
  notice?: { kind: 'info' | 'warn'; title: string; description?: string };
  error?: string;
  /** 있으면 확인 버튼이 막히고 그 위에 보인다. */
  disabledReason?: string;
  /** 있으면 다시 받기 버튼이 막히고 왼쪽에 보인다. */
  resendWait?: string;
};

/** 문자 확인 화면의 안내와 버튼 상태. 글은 docs/member-app/copy.md의 흐름 2와 공통 표를 따른다. */
export function getOtpView(input: Input): OtpView {
  const { code, offline, waitSeconds, limited, reauth } = input;
  const isWaiting = waitSeconds > 0;
  const wait = limited ? waitLabel(waitSeconds) : `${waitSeconds}초`;
  const resendWait = isWaiting ? `다시 받기까지 ${wait}` : undefined;
  const problem = input.problem ?? (input.expired && !reauth ? 'expired' : null);
  const error = problem ? errors[problem] : undefined;

  if (offline) {
    return {
      notice: {
        kind: 'warn',
        title: '인터넷에 연결되어 있지 않아요',
        description: '연결되면 다시 시도해 주세요.',
      },
      error,
      disabledReason: '연결되면 확인할 수 있어요',
      resendWait,
    };
  }
  const needsNew = reauth || problem === 'expired' || problem === 'used';
  return {
    notice: getNotice(input, isWaiting ? wait : null),
    error,
    disabledReason: needsNew
      ? '새 인증번호를 받아 주세요'
      : code.length < 6
        ? '인증번호 6자리를 입력해 주세요'
        : undefined,
    resendWait,
  };
}

const errors: Record<OtpProblem, string> = {
  wrong: '인증번호가 맞지 않아요. 다시 입력해 주세요',
  expired: '인증 시간이 지났어요',
  used: '이 인증번호는 더 쓸 수 없어요',
};

function getNotice({ limited, resendLost, reauth }: Input, wait: string | null): OtpView['notice'] {
  if (limited && wait) return limitedNotice(wait);
  if (resendLost) {
    return {
      kind: 'warn',
      title: '인증번호를 보냈는지 확인하지 못했어요',
      description: '연결을 확인한 뒤 다시 시도해 주세요.',
    };
  }
  if (reauth) {
    return {
      kind: 'warn',
      title: '인증한 지 10분이 지났어요',
      description: '가입을 마치려면 새 인증번호를 받아 주세요.',
    };
  }
  return undefined;
}

/** 발송 제한 안내. 번호를 넣는 화면과 문자 확인 화면이 함께 쓴다. */
function limitedNotice(wait: string) {
  return {
    kind: 'info',
    title: '지금은 인증번호를 보낼 수 없어요',
    description: `${wait} 뒤에 다시 받을 수 있어요.`,
  } as const;
}

/**
 * 인증번호를 받으려던 결과. registered·not-member: 가입 여부가 맞지 않아 보내지 않음,
 * failed: 01이나 A1의 실패, reauth: 인증한 지 10분이 지나 번호부터 다시 받음(번호 변경에서는 비밀번호부터),
 * taken: 번호 변경에서 다른 계정이 쓰고 있는 번호. 가입을 마치지 않은 계정일 수 있어 가입됐다고 하지 않는다.
 */
export type RequestResult = 'registered' | 'not-member' | 'failed' | 'reauth' | 'taken';

type RequestInput = {
  /** 입력이 덜 됐거나 잘못된 까닭 */
  formReason?: string;
  offline: boolean;
  /** 발송 제한(429)이 풀릴 때까지 남은 초. 제한이 없으면 0이다. */
  limitedSeconds: number;
  result: RequestResult | null;
};

export type RequestView = Pick<OtpView, 'notice' | 'disabledReason'>;

const resultNotices: Record<RequestResult, RequestView['notice']> = {
  registered: {
    kind: 'info',
    title: '이미 가입된 번호예요',
    description: '이 번호로 로그인해 주세요.',
  },
  'not-member': {
    kind: 'info',
    title: '가입된 계정이 없어요',
    description: '이 번호로 회원가입할 수 있어요.',
  },
  failed: {
    kind: 'warn',
    title: '번호를 확인하지 못했어요',
    description: '연결을 확인한 뒤 다시 시도해 주세요.',
  },
  reauth: {
    kind: 'warn',
    title: '인증한 지 10분이 지났어요',
    description: '비밀번호를 바꾸려면 새 인증번호를 받아 주세요.',
  },
  taken: {
    kind: 'warn',
    title: '지금은 이 번호로 바꿀 수 없어요',
    description: '잠시 뒤에 다시 시도해 주세요.',
  },
};

/** 번호를 넣는 화면의 인증번호 받기 버튼과 그 결과 안내. 가입, 비밀번호 찾기, 번호 변경이 함께 쓴다. */
export function getRequestView(input: RequestInput): RequestView {
  const { formReason, offline, limitedSeconds, result } = input;
  const notice = result ? resultNotices[result] : undefined;
  // 이 두 결과에서는 인증번호를 받지 않고 로그인이나 가입으로 간다.
  if (result === 'registered' || result === 'not-member') return { notice };
  if (offline) {
    return {
      notice: {
        kind: 'warn',
        title: '인터넷에 연결되어 있지 않아요',
        description: '연결되면 다시 시도해 주세요.',
      },
      disabledReason: '연결되면 인증번호를 받을 수 있어요',
    };
  }
  if (limitedSeconds > 0) {
    const wait = waitLabel(limitedSeconds);
    return {
      notice: limitedNotice(wait),
      disabledReason: `${wait} 뒤에 인증번호를 받을 수 있어요`,
    };
  }
  return { notice, disabledReason: formReason };
}
