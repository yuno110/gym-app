import type { LoginFailure } from '../session/session';
import { waitLabel } from '../dates/wait';

/** 비밀번호를 다시 확인하는 까닭 */
export type PasswordPurpose = 'phone' | 'withdraw';

/** 화면마다 다른 글. docs/member-app/copy.md의 F7-15~F7-18, F7-53~F7-55, F9-18~F9-21, F9-28이다. */
export const passwordTexts = {
  phone: {
    lead: '번호를 바꾸려면 지금 비밀번호를 입력해 주세요.',
    button: '확인',
    action: '확인할 수 있어요',
    expiredTitle: '비밀번호를 확인한 지 10분이 지났어요',
    expiredBody: '번호를 바꾸려면 비밀번호를 다시 입력해 주세요.',
  },
  withdraw: {
    lead: '탈퇴하려면 지금 비밀번호를 입력해 주세요.',
    button: '탈퇴하기',
    action: '탈퇴할 수 있어요',
    expiredTitle: '비밀번호를 확인한 지 5분이 지났어요',
    expiredBody: '탈퇴하려면 비밀번호를 다시 입력해 주세요.',
  },
};

type Input = {
  purpose: PasswordPurpose;
  password: string;
  offline: boolean;
  /** 확인한 지 오래돼 다시 확인한다. */
  expired: boolean;
  /** 마지막 확인의 실패. 칸을 고치면 지운다. */
  failure: LoginFailure | null;
  /** 잠금(429)이 풀릴 때까지 남은 초 */
  waitSeconds: number;
};

export type PasswordView = {
  notice?: { kind: 'info' | 'warn'; title: string; description: string };
  error?: string;
  /** 있으면 버튼이 막히고 그 위에 보인다. */
  disabledReason?: string;
};

/** 비밀번호 확인 화면의 안내와 버튼 상태 */
export function getPasswordView(input: Input): PasswordView {
  const { purpose, password, offline, expired, failure, waitSeconds } = input;
  const texts = passwordTexts[purpose];
  if (offline) {
    return {
      notice: {
        kind: 'warn',
        title: '인터넷에 연결되어 있지 않아요',
        description: '연결되면 다시 시도해 주세요.',
      },
      disabledReason: `연결되면 ${texts.action}`,
    };
  }
  if (waitSeconds > 0) {
    const wait = waitLabel(waitSeconds);
    return {
      notice: {
        kind: 'info',
        title: '잠시 비밀번호를 확인할 수 없어요',
        description: `${wait} 뒤에 다시 시도할 수 있어요.`,
      },
      disabledReason: `${wait} 뒤에 ${texts.action}`,
    };
  }
  const disabledReason = password === '' ? '비밀번호를 입력해 주세요' : undefined;
  if (failure?.kind === 'rejected' && failure.code === 'INVALID_INPUT') {
    return { error: '비밀번호가 맞지 않아요. 다시 입력해 주세요', disabledReason };
  }
  // 잠금이 풀린 뒤에는 남길 안내가 없다.
  if (failure && !(failure.kind === 'rejected' && failure.code === 'LOGIN_LOCKED')) {
    return {
      notice: {
        kind: 'warn',
        title: '비밀번호를 확인하지 못했어요',
        description: '연결을 확인한 뒤 다시 시도해 주세요.',
      },
      disabledReason,
    };
  }
  return {
    notice: expired
      ? { kind: 'warn', title: texts.expiredTitle, description: texts.expiredBody }
      : undefined,
    disabledReason,
  };
}
