import type {
  Login,
  MyProfile,
  Registration,
  SignupRequest,
  SignupStatus,
} from '../../../contracts/generated/member';
import type { OtpPurpose } from '../api/auth';
import {
  createAuthTokens,
  type CallOptions,
  type LoginOwner,
  type MemberResult,
  type SavedLogin,
} from '../api/auth-tokens';
import type { ApiResult } from '../api/result';

/** 로그아웃하려던 세션과 요청 키. 앱이 꺼져도 다음에 켤 때 같은 키로 이어서 끝낸다. */
export type Ending = { sessionId: string; requestId: string };

/**
 * 보낸 탈퇴(34). 앱이 꺼져도 다음에 켤 때 이어서 확인한다. phone은 탈퇴 직전에 읽은 내 번호로, 로그인이
 * 끝난 뒤에 탈퇴됐는지 01로 확인하는 데만 쓰고 확인이 끝나면 지운다.
 */
export type Withdrawal = { sessionId: string; requestId: string; phone: string; sentAt: number };

/** 답을 잃은 탈퇴는 누른 지 10분 안에만 다시 보낸다. 다른 변경(commands.ts)과 같다. */
const WITHDRAW_WITHIN_MS = 10 * 60_000;

export type SessionState =
  /** 시작할 때의 로그인 확인. again은 "확인 재개"를 눌러 다시 확인하는 중 */
  | { kind: 'checking'; again: boolean }
  | { kind: 'ending-resume' }
  /** 확인하지 못했다. 저장한 자료는 그대로다. signup은 가입 도중이었다는 뜻이다. */
  | { kind: 'hold'; signup: boolean }
  /** open이 있으면 로그인 화면 대신 가입이나 찾기의 첫 화면을 연다. */
  | { kind: 'signed-out'; notice?: 'gone' | 'not-allowed'; open?: 'signup' | 'reset' }
  /** 인증번호를 확인하고 가입을 마무리하는 중. 약관이 바뀌어 다시 동의받는 동안도 여기다. */
  | { kind: 'signing-up' }
  /** 비밀번호 찾기의 인증을 마쳐 새 비밀번호를 정할 수 있다. */
  | { kind: 'resetting' }
  /** 끊긴 가입이 어떻게 됐는지 02로 확인하는 중. submitted면 가입 요청(03)을 보낸 뒤다. */
  | { kind: 'checking-signup'; submitted: boolean }
  /** 이어 갈 수 없는 로그인을 끝내는 중. ended가 되면 다음 화면으로 갈 수 있다. */
  | { kind: 'stopped'; reason: StopReason; ended: boolean }
  /** finished는 방금 가입이나 비밀번호 찾기를 마쳤다는 뜻이다. */
  | ({ kind: 'signed-in'; finished?: 'signup' | 'reset' } & LoginOwner)
  | { kind: 'logging-out' }
  /** 탈퇴를 보냈거나 처리됐는지 확인하는 중 */
  | { kind: 'withdrawing' }
  /** 탈퇴가 처리됐는지 모른다. repeat은 다시 확인해도 몰랐다는 뜻이다. */
  | { kind: 'withdrawal-unknown'; repeat: boolean }
  /** 탈퇴되지 않았고 로그인도 그대로다. 비밀번호를 확인한 지 5분이 지나 다시 확인해야 한다. */
  | { kind: 'withdrawal-reauth' }
  | { kind: 'withdrawn' };

export type StopReason =
  /** 가입을 마치지 않은 계정으로 로그인함 */
  | 'incomplete'
  /** 가입이 도중에 끊겨 처음부터 다시 해야 함 */
  | 'restart'
  /** 인증하고 보니 이미 가입된 번호임 */
  | 'already-member'
  /** 관리자 전용 계정이라 가입할 수 없음 */
  | 'not-allowed'
  /** 비밀번호 찾기로 인증하고 보니 가입된 계정이 없음 */
  | 'not-member'
  /** 비밀번호가 바뀌었는지 알 수 없어 찾기를 처음부터 다시 해야 함 */
  | 'reset-lost';

/** 가입 화면이 받은 값. 메모리에만 두고 저장하지 않는다. */
export type SignupForm = Omit<SignupRequest, 'requestId'> & { password: string };

/** 가입 화면이 이어서 받아야 하는 것. terms: 바뀐 약관의 동의, otp: 새 인증번호 */
export type SignupRetry = 'terms' | 'otp';

/** 새 비밀번호를 정하지 못한 까닭. reused: 예전과 같은 비밀번호, otp: 새로 인증해야 함 */
export type ResetRetry = 'reused' | 'otp';

export type LoginFailure = Exclude<ApiResult<never>, { kind: 'success' }>;

export type SessionStore = {
  readLogin(): Promise<SavedLogin | null>;
  writeLogin(login: SavedLogin | null): Promise<void>;
  readEnding(): Promise<Ending | null>;
  writeEnding(ending: Ending | null): Promise<void>;
  readWithdrawal(): Promise<Withdrawal | null>;
  writeWithdrawal(withdrawal: Withdrawal | null): Promise<void>;
};

export type AuthApi = {
  login(phone: string, password: string): Promise<ApiResult<Login>>;
  refresh(refreshToken: string): Promise<ApiResult<Login>>;
  signupStatus(accessToken: string): Promise<ApiResult<SignupStatus>>;
  logout(accessToken: string, requestId: string): Promise<ApiResult<unknown>>;
  verifyOtp(phone: string, code: string, purpose: OtpPurpose): Promise<ApiResult<Login>>;
  setPassword(accessToken: string, password: string): Promise<ApiResult<unknown>>;
  completeSignup(accessToken: string, body: SignupRequest): Promise<ApiResult<unknown>>;
  isRegistered(phone: string): Promise<ApiResult<Registration>>;
  getProfile(accessToken: string): Promise<ApiResult<MyProfile>>;
  withdraw(accessToken: string, requestId: string): Promise<ApiResult<unknown>>;
};

/** 끝난 로그인의 안내에서 갈 곳. 없으면 로그인 화면이다. */
const nextScreen: Partial<Record<StopReason, 'signup' | 'reset'>> = {
  incomplete: 'signup',
  restart: 'signup',
  'not-member': 'signup',
  'reset-lost': 'reset',
};

type Options = {
  store: SessionStore;
  api: AuthApi;
  newRequestId: () => string;
  now?: () => number;
};

/** 로그인 상태와 그 순서를 맡는다. 화면은 상태를 보고 그리기만 한다. */
export function createSession({ store, api, newRequestId, now = Date.now }: Options) {
  let state: SessionState = { kind: 'checking', again: false };
  const listeners = new Set<() => void>();
  let started = false;
  let loaded = false;
  let signingIn = false;
  let ending: Ending | null = null;
  let withdrawal: Withdrawal | null = null;

  const setState = (next: SessionState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const tokens = createAuthTokens({
    store,
    refresh: (refreshToken) => api.refresh(refreshToken),
    onGone: () => setState({ kind: 'signed-out', notice: 'gone' }),
  });

  const isSignup = () => tokens.pendingStep()?.startsWith('signup') ?? false;
  const hold = () => setState({ kind: 'hold', signup: isSignup() });

  /** 앱을 켰을 때와 "확인 재개"를 눌렀을 때 */
  async function start() {
    if (started && state.kind !== 'hold') return;
    setState({ kind: 'checking', again: started });
    started = true;
    try {
      if (!loaded) {
        await tokens.load();
        ending = await store.readEnding();
        withdrawal = await store.readWithdrawal();
        loaded = true;
      }
      const owner = tokens.current();
      if (ending && ending.sessionId === owner?.sessionId) {
        setState({ kind: 'ending-resume' });
        return await end(
          tokens.pendingStep() === 'reset-submitting'
            ? { kind: 'stopped', reason: 'reset-lost', ended: true }
            : { kind: 'signed-out' },
        );
      }
      if (ending) {
        // 로그인 자료까지 지운 뒤 꺼졌다. 남은 기록만 치운다.
        await store.writeEnding(null);
        ending = null;
      }
      if (withdrawal && withdrawal.sessionId === owner?.sessionId) return await checkWithdrawal();
      // 탈퇴를 마치고 로그인 자료까지 지운 뒤 꺼졌다. 남은 기록만 치운다.
      if (withdrawal) await forgetWithdrawal();
      if (owner && isSignup()) await checkSignup();
      else if (owner) await checkMember();
      else setState({ kind: 'signed-out' });
    } catch {
      console.warn('로그인 상태를 확인하지 못했어요.');
      hold();
    }
  }

  /** 02로 가입을 마친 회원인지 확인한다. 접근 토큰이 없으면 이 호출이 A5부터 보낸다. */
  async function checkMember() {
    await decide(await tokens.call((accessToken) => api.signupStatus(accessToken)));
  }

  /** 끊긴 가입을 확인한다. 비밀번호 설정(A4)과 가입 요청(03)은 다시 보내지 않는다. */
  async function checkSignup() {
    setState({ kind: 'checking-signup', submitted: tokens.pendingStep() === 'signup-submitting' });
    await checkMember();
  }

  /** 02의 답으로 다음 화면을 정한다. docs/member-app/screen-flows.md #start의 true/false 표와 같다. */
  async function decide(result: MemberResult<SignupStatus>) {
    // 로그인이 끝난 것으로 확인돼 이미 로그인 화면으로 갔다.
    if (result.kind === 'dropped') return;
    const pending = tokens.pendingStep();

    if (result.kind === 'success' && result.data.registered === true) {
      // 가입 요청을 보내기 전인데 이미 회원이면 다른 곳에서 가입한 번호다.
      if (pending === 'signup-verified') await stop('already-member');
      else if (pending === 'reset-verified') setState({ kind: 'resetting' });
      else if (pending === 'reset-submitting') await stop('reset-lost');
      else await enter();
    } else if (result.kind === 'success' && result.data.registered === false) {
      await stop(isSignup() ? 'restart' : pending ? 'not-member' : 'incomplete');
    } else if (result.kind === 'rejected' && result.code === 'ACCESS_DENIED') {
      if (isSignup()) return await stop('not-allowed');
      if (pending) setState({ kind: 'ending-resume' });
      await end({ kind: 'signed-out', notice: 'not-allowed' });
    } else {
      hold();
    }
  }

  async function enter() {
    const pending = tokens.pendingStep();
    const finished = pending && (isSignup() ? 'signup' : 'reset');
    if (pending) await tokens.setPendingStep(undefined);
    const owner = tokens.current();
    if (owner) setState({ kind: 'signed-in', ...owner, ...(finished && { finished }) });
  }

  async function stop(reason: StopReason) {
    setState({ kind: 'stopped', reason, ended: false });
    await end({ kind: 'stopped', reason, ended: true });
  }

  /** 03. 보내기 전에 "전송 중"으로 적어 둬서, 답을 잃거나 앱이 꺼져도 다시 보내지 않고 02로 확인한다. */
  async function submitSignup({ password: _, ...form }: SignupForm): Promise<SignupRetry | null> {
    await tokens.setPendingStep('signup-submitting');
    const body = { ...form, requestId: newRequestId() };
    const result = await tokens.call((accessToken) => api.completeSignup(accessToken, body));
    if (result.kind === 'dropped') return null;
    if (result.kind === 'success') {
      await enter();
      return null;
    }
    // 서버가 분명히 거절했으면 보내지 않은 것과 같다.
    if (result.kind === 'rejected' && result.status < 500) {
      await tokens.setPendingStep('signup-verified');
      if (result.code === 'TERMS_CHANGED') return 'terms';
      if (result.code === 'REAUTH_REQUIRED') return await askNewOtp();
    }
    await checkSignup();
    return null;
  }

  /** 인증한 지 10분이 지났다. 새 인증번호는 새 로그인을 만들므로 지금 로그인은 끝낸다. */
  async function askNewOtp(): Promise<'otp' | null> {
    await end({ kind: 'signed-out' });
    return tokens.current() ? null : 'otp';
  }

  /** 저장소 오류가 나면 단정하지 않고 보류한다. 확인 재개가 02부터 다시 본다. */
  async function holdOnError<T>(work: () => Promise<T | null>) {
    try {
      return await work();
    } catch {
      console.warn('가입이나 비밀번호 찾기를 마치지 못했어요.');
      hold();
      return null;
    }
  }

  /** A2. 성공하면 도중 기록이 붙은 로그인이 생긴다. 실패하면 이유를 돌려준다. */
  async function verifyOtp(phone: string, code: string, purpose: OtpPurpose) {
    const result = await api.verifyOtp(phone, code, purpose);
    if (result.kind !== 'success') return result;
    try {
      await tokens.begin(result.data, purpose === 'reset' ? 'reset-verified' : 'signup-verified');
      return null;
    } catch {
      console.warn('인증한 정보를 저장하지 못했어요.');
      return { kind: 'no-response', reason: 'network' } as const;
    }
  }

  /** 이 폰의 세션만 끝낸다. 종료 의사 저장 → E1 → 자료 지우기 순서를 지킨다. */
  async function end(next: SessionState) {
    const owner = tokens.current();
    if (!owner) return;
    tokens.stop();
    try {
      if (!ending) {
        const intent = { sessionId: owner.sessionId, requestId: newRequestId() };
        await store.writeEnding(intent);
        ending = intent;
      }
      const { requestId } = ending;
      const result = await tokens.sendLast((accessToken) => api.logout(accessToken, requestId));
      if (result.kind !== 'success' && result.kind !== 'gone') return hold();
      await tokens.clear();
      await store.writeEnding(null);
      ending = null;
      setState(next);
    } catch {
      console.warn('로그아웃을 마치지 못했어요.');
      // 종료 의사도 저장하지 못했으면 시작하지 않은 것이다.
      if (!ending) tokens.allow();
      hold();
    }
  }

  /**
   * 34를 보내거나, 답을 잃은 34를 같은 키로 다시 보내 결과를 확인한다. 탈퇴됐다고 하는 것은 서버가 처리했다고
   * 답했거나, 로그인이 없어졌고 01도 가입되지 않은 번호라고 할 때뿐이다.
   */
  async function checkWithdrawal() {
    if (!withdrawal) return;
    const { phone, requestId, sentAt } = withdrawal;
    const repeat = state.kind === 'withdrawal-unknown';
    setState({ kind: 'withdrawing' });
    tokens.stop();
    try {
      const elapsed = now() - sentAt;
      // 너무 오래됐으면 다시 보내지 않고, 로그인이 살아 있는지만 02로 본다.
      const canSend = elapsed >= 0 && elapsed < WITHDRAW_WITHIN_MS;
      const result = await tokens.sendLast<unknown>((accessToken) =>
        canSend ? api.withdraw(accessToken, requestId) : api.signupStatus(accessToken),
      );
      if (result.kind === 'success' && canSend) return await finishWithdrawal({ kind: 'withdrawn' });
      if (
        result.kind === 'success' ||
        (result.kind === 'rejected' && result.code === 'REAUTH_REQUIRED')
      ) {
        // 로그인이 살아 있으니 탈퇴되지 않았다.
        await forgetWithdrawal();
        tokens.allow();
        return setState({ kind: 'withdrawal-reauth' });
      }
      if (result.kind === 'gone') {
        const status = await api.isRegistered(phone);
        const registered = status.kind === 'success' ? status.data.registered : undefined;
        if (registered === false) return await finishWithdrawal({ kind: 'withdrawn' });
        // 이 폰의 로그인은 끝났는데 가입된 번호다. 탈퇴됐는지 단정하지 않고 로그인 화면으로 보낸다.
        if (registered === true && repeat) {
          return await finishWithdrawal({ kind: 'signed-out', notice: 'gone' });
        }
      }
    } catch {
      console.warn('탈퇴를 확인하지 못했어요.');
    }
    setState({ kind: 'withdrawal-unknown', repeat });
  }

  async function finishWithdrawal(next: SessionState) {
    await tokens.clear();
    await forgetWithdrawal();
    setState(next);
  }

  async function forgetWithdrawal() {
    await store.writeWithdrawal(null);
    withdrawal = null;
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    start,

    /** A3 → 02. 로그인하지 못했으면 이유를 돌려주고, 성공하면 상태가 바뀐다. */
    async login(phone: string, password: string): Promise<LoginFailure | null> {
      if (state.kind !== 'signed-out' || signingIn) return null;
      signingIn = true;
      setState({ kind: 'signed-out' });
      try {
        const result = await api.login(phone, password);
        if (result.kind !== 'success') return result;
        try {
          await tokens.begin(result.data);
        } catch {
          console.warn('로그인 정보를 저장하지 못했어요.');
          return { kind: 'no-response', reason: 'network' };
        }
        await checkMember();
        return null;
      } finally {
        signingIn = false;
      }
    },

    async logout() {
      if (state.kind !== 'signed-in') return;
      setState({ kind: 'logging-out' });
      await end({ kind: 'signed-out' });
    },

    /** A2. 실패하면 이유를 돌려준다. 성공하면 가입 도중의 로그인이 생기고, 이어서 finishSignup을 부른다. */
    async verifySignup(phone: string, code: string): Promise<LoginFailure | null> {
      const failure = await verifyOtp(phone, code, 'sign_in');
      if (!failure) setState({ kind: 'signing-up' });
      return failure;
    },

    /** 02 → A4 → 03. 화면에서 더 받을 것이 있으면 돌려주고, 끝났으면 상태가 바뀐다. */
    finishSignup: (form: SignupForm) =>
      holdOnError(async () => {
        const status = await tokens.call((accessToken) => api.signupStatus(accessToken));
        if (status.kind !== 'success' || status.data.registered !== false) {
          await decide(status);
          return null;
        }
        const saved = await tokens.call((accessToken) =>
          api.setPassword(accessToken, form.password),
        );
        if (saved.kind === 'dropped') return null;
        if (saved.kind === 'success') return await submitSignup(form);
        if (saved.kind === 'rejected' && saved.code === 'REAUTH_REQUIRED') return await askNewOtp();
        await checkSignup();
        return null;
      }),

    /** 바뀐 약관에 다시 동의한 뒤 03만 새 요청으로 보낸다. 비밀번호는 이미 저장됐다. */
    resubmitSignup: (form: SignupForm) => holdOnError(() => submitSignup(form)),

    /** 찾기의 A2 → 02. 실패하면 이유를 돌려주고, 성공하면 상태가 바뀐다. */
    async verifyReset(phone: string, code: string): Promise<LoginFailure | null> {
      const failure = await verifyOtp(phone, code, 'reset');
      if (failure) return failure;
      return await holdOnError<never>(async () => {
        await checkMember();
        return null;
      });
    },

    /**
     * 찾기의 A4. 보내기 전에 "전송 중"으로 적어 둬서, 답을 잃거나 앱이 꺼져도 다시 보내지 않는다.
     * 결과를 모르면 바뀌었는지 짐작하지 않고 이번 로그인을 끝낸 뒤 처음부터 다시 찾게 한다.
     */
    resetPassword: (password: string) =>
      holdOnError(async (): Promise<ResetRetry | null> => {
        if (state.kind !== 'resetting') return null;
        await tokens.setPendingStep('reset-submitting');
        const result = await tokens.call((accessToken) => api.setPassword(accessToken, password));
        if (result.kind === 'success') {
          await enter();
          return null;
        }
        if (result.kind === 'dropped') {
          // 그사이 이 로그인이 끝났다. 다른 폰에서 먼저 비밀번호를 바꾼 경우다.
          setState({ kind: 'stopped', reason: 'reset-lost', ended: true });
          return null;
        }
        // 서버가 분명히 거절했으면 보내지 않은 것과 같다.
        if (result.kind === 'rejected' && result.status < 500) {
          await tokens.setPendingStep('reset-verified');
          if (result.code === 'PASSWORD_REUSED') return 'reused';
          if (result.code === 'REAUTH_REQUIRED') return await askNewOtp();
        }
        await checkMember();
        return null;
      }),

    /** 새 비밀번호를 정하지 않고 그만둔다. 인증으로 생긴 로그인도 끝낸다. */
    async cancelReset() {
      if (state.kind !== 'resetting') return;
      setState({ kind: 'ending-resume' });
      await end({ kind: 'signed-out' });
    },

    /** 끝난 로그인의 안내에서 로그인, 가입 첫 화면, 찾기 첫 화면 중 알맞은 곳으로 간다. */
    leaveStopped() {
      if (state.kind !== 'stopped' || !state.ended) return;
      const open = nextScreen[state.reason];
      setState({ kind: 'signed-out', ...(open && { open }) });
    },

    /**
     * 비밀번호를 확인한 뒤 탈퇴한다. X2로 지금 번호를 읽어 적어 두고 34를 보낸다. 34를 보내지 못했으면
     * false다. 보낸 뒤에는 상태가 바뀐다.
     */
    async withdraw(): Promise<boolean> {
      const profile = await tokens.call((accessToken) => api.getProfile(accessToken));
      if (profile.kind === 'dropped') return true;
      const owner = tokens.current();
      if (profile.kind !== 'success' || !owner) return false;
      const next: Withdrawal = {
        sessionId: owner.sessionId,
        requestId: newRequestId(),
        phone: profile.data.phone,
        sentAt: now(),
      };
      try {
        await store.writeWithdrawal(next);
      } catch {
        console.warn('탈퇴를 시작하지 못했어요.');
        return false;
      }
      withdrawal = next;
      await checkWithdrawal();
      return true;
    },

    /** 탈퇴됐는지 모를 때 다시 확인한다. */
    async recheckWithdrawal() {
      if (state.kind === 'withdrawal-unknown') await checkWithdrawal();
    },

    /** 탈퇴하지 않고 회원 화면으로 돌아간다. */
    async cancelWithdrawal() {
      if (state.kind === 'withdrawal-reauth') await enter();
    },

    /** 탈퇴 완료 화면에서 로그인 화면으로 간다. */
    leaveWithdrawn() {
      if (state.kind === 'withdrawn') setState({ kind: 'signed-out' });
    },

    /** 로그인이 필요한 API는 모두 이 함수로 부른다. */
    call<T>(
      request: (accessToken: string) => Promise<ApiResult<T>>,
      options?: CallOptions,
    ): Promise<MemberResult<T>> {
      return tokens.call(request, options);
    },

    /**
     * 회원 화면을 쓰는 중에 볼 수 없다는 답을 받으면 02로 지금도 회원인지 한 번 확인한다. 회원이 아니면
     * 앱을 켰을 때처럼 이번 로그인을 끝낸다. 확인하지 못한 것은 아무것도 바꾸지 않는다.
     */
    async confirmMember(): Promise<MemberResult<SignupStatus>> {
      const result = await tokens.call((accessToken) => api.signupStatus(accessToken), {
        automatic: true,
      });
      const refused =
        (result.kind === 'success' && result.data.registered === false) ||
        (result.kind === 'rejected' && result.code === 'ACCESS_DENIED');
      if (refused && state.kind === 'signed-in') await decide(result);
      return result;
    },

    allowRenewal: tokens.allowRenewal,
  };
}
