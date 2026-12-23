import type { Login, SignupRequest, SignupStatus } from '../../../contracts/generated/member';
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

export type SessionState =
  /** 시작할 때의 로그인 확인. again은 "확인 재개"를 눌러 다시 확인하는 중 */
  | { kind: 'checking'; again: boolean }
  | { kind: 'ending-resume' }
  /** 확인하지 못했다. 저장한 자료는 그대로다. signup은 가입 도중이었다는 뜻이다. */
  | { kind: 'hold'; signup: boolean }
  /** signup이면 로그인 화면 대신 가입 첫 화면(약관)을 연다. */
  | { kind: 'signed-out'; notice?: 'gone' | 'not-allowed'; signup?: true }
  /** 인증번호를 확인하고 가입을 마무리하는 중. 약관이 바뀌어 다시 동의받는 동안도 여기다. */
  | { kind: 'signing-up' }
  /** 끊긴 가입이 어떻게 됐는지 02로 확인하는 중. submitted면 가입 요청(03)을 보낸 뒤다. */
  | { kind: 'checking-signup'; submitted: boolean }
  /** 이어 갈 수 없는 로그인을 끝내는 중. ended가 되면 다음 화면으로 갈 수 있다. */
  | { kind: 'stopped'; reason: StopReason; ended: boolean }
  /** joined는 방금 가입을 마쳤다는 뜻이다. */
  | ({ kind: 'signed-in'; joined?: true } & LoginOwner)
  | { kind: 'logging-out' };

export type StopReason =
  /** 가입을 마치지 않은 계정으로 로그인함 */
  | 'incomplete'
  /** 가입이 도중에 끊겨 처음부터 다시 해야 함 */
  | 'restart'
  /** 인증하고 보니 이미 가입된 번호임 */
  | 'already-member'
  /** 관리자 전용 계정이라 가입할 수 없음 */
  | 'not-allowed';

/** 가입 화면이 받은 값. 메모리에만 두고 저장하지 않는다. */
export type SignupForm = Omit<SignupRequest, 'requestId'> & { password: string };

/** 가입 화면이 이어서 받아야 하는 것. terms: 바뀐 약관의 동의, otp: 새 인증번호 */
export type SignupRetry = 'terms' | 'otp';

export type LoginFailure = Exclude<ApiResult<never>, { kind: 'success' }>;

export type SessionStore = {
  readLogin(): Promise<SavedLogin | null>;
  writeLogin(login: SavedLogin | null): Promise<void>;
  readEnding(): Promise<Ending | null>;
  writeEnding(ending: Ending | null): Promise<void>;
};

export type AuthApi = {
  login(phone: string, password: string): Promise<ApiResult<Login>>;
  refresh(refreshToken: string): Promise<ApiResult<Login>>;
  signupStatus(accessToken: string): Promise<ApiResult<SignupStatus>>;
  logout(accessToken: string, requestId: string): Promise<ApiResult<unknown>>;
  verifyOtp(phone: string, code: string): Promise<ApiResult<Login>>;
  setPassword(accessToken: string, password: string): Promise<ApiResult<unknown>>;
  completeSignup(accessToken: string, body: SignupRequest): Promise<ApiResult<unknown>>;
};

type Options = { store: SessionStore; api: AuthApi; newRequestId: () => string };

/** 로그인 상태와 그 순서를 맡는다. 화면은 상태를 보고 그리기만 한다. */
export function createSession({ store, api, newRequestId }: Options) {
  let state: SessionState = { kind: 'checking', again: false };
  const listeners = new Set<() => void>();
  let started = false;
  let loaded = false;
  let signingIn = false;
  let ending: Ending | null = null;

  const setState = (next: SessionState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const tokens = createAuthTokens({
    store,
    refresh: (refreshToken) => api.refresh(refreshToken),
    onGone: () => setState({ kind: 'signed-out', notice: 'gone' }),
  });

  const hold = () => setState({ kind: 'hold', signup: tokens.signupStep() !== undefined });

  /** 앱을 켰을 때와 "확인 재개"를 눌렀을 때 */
  async function start() {
    if (started && state.kind !== 'hold') return;
    setState({ kind: 'checking', again: started });
    started = true;
    try {
      if (!loaded) {
        await tokens.load();
        ending = await store.readEnding();
        loaded = true;
      }
      const owner = tokens.current();
      if (ending && ending.sessionId === owner?.sessionId) {
        setState({ kind: 'ending-resume' });
        return await end({ kind: 'signed-out' });
      }
      if (ending) {
        // 로그인 자료까지 지운 뒤 꺼졌다. 남은 기록만 치운다.
        await store.writeEnding(null);
        ending = null;
      }
      if (owner && tokens.signupStep()) await checkSignup();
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
    setState({ kind: 'checking-signup', submitted: tokens.signupStep() === 'submitting' });
    await checkMember();
  }

  /** 02의 답으로 다음 화면을 정한다. docs/member-app/screen-flows.md #start의 true/false 표와 같다. */
  async function decide(result: MemberResult<SignupStatus>) {
    // 로그인이 끝난 것으로 확인돼 이미 로그인 화면으로 갔다.
    if (result.kind === 'dropped') return;
    const signup = tokens.signupStep();

    if (result.kind === 'success' && result.data.registered === true) {
      // 가입 요청을 보내기 전인데 이미 회원이면 다른 곳에서 가입한 번호다.
      if (signup === 'verified') await stop('already-member');
      else await enter();
    } else if (result.kind === 'success' && result.data.registered === false) {
      await stop(signup ? 'restart' : 'incomplete');
    } else if (result.kind === 'rejected' && result.code === 'ACCESS_DENIED') {
      if (signup) await stop('not-allowed');
      else await end({ kind: 'signed-out', notice: 'not-allowed' });
    } else {
      hold();
    }
  }

  async function enter() {
    const joined = tokens.signupStep() !== undefined;
    if (joined) await tokens.setSignupStep(undefined);
    const owner = tokens.current();
    if (owner) setState({ kind: 'signed-in', ...owner, ...(joined && { joined }) });
  }

  async function stop(reason: StopReason) {
    setState({ kind: 'stopped', reason, ended: false });
    await end({ kind: 'stopped', reason, ended: true });
  }

  /** 03. 보내기 전에 "전송 중"으로 적어 둬서, 답을 잃거나 앱이 꺼져도 다시 보내지 않고 02로 확인한다. */
  async function submitSignup({ password: _, ...form }: SignupForm): Promise<SignupRetry | null> {
    await tokens.setSignupStep('submitting');
    const body = { ...form, requestId: newRequestId() };
    const result = await tokens.call((accessToken) => api.completeSignup(accessToken, body));
    if (result.kind === 'dropped') return null;
    if (result.kind === 'success') {
      await enter();
      return null;
    }
    // 서버가 분명히 거절했으면 보내지 않은 것과 같다.
    if (result.kind === 'rejected' && result.status < 500) {
      await tokens.setSignupStep('verified');
      if (result.code === 'TERMS_CHANGED') return 'terms';
      if (result.code === 'REAUTH_REQUIRED') return await askNewOtp();
    }
    await checkSignup();
    return null;
  }

  /** 인증한 지 10분이 지났다. 새 인증번호는 새 로그인을 만들므로 지금 로그인은 끝낸다. */
  async function askNewOtp(): Promise<SignupRetry | null> {
    await end({ kind: 'signed-out' });
    return tokens.current() ? null : 'otp';
  }

  /** 저장소 오류가 나면 단정하지 않고 보류한다. 확인 재개가 02부터 다시 본다. */
  async function holdOnError(work: () => Promise<SignupRetry | null>) {
    try {
      return await work();
    } catch {
      console.warn('가입을 마치지 못했어요.');
      hold();
      return null;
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
      if (!(await tokens.end((accessToken) => api.logout(accessToken, requestId)))) {
        return hold();
      }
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
      const result = await api.verifyOtp(phone, code);
      if (result.kind !== 'success') return result;
      try {
        await tokens.begin(result.data, 'verified');
      } catch {
        console.warn('가입 정보를 저장하지 못했어요.');
        return { kind: 'no-response', reason: 'network' };
      }
      setState({ kind: 'signing-up' });
      return null;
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

    /** 끝난 로그인의 안내에서 로그인이나 가입 첫 화면으로 간다. */
    leaveStopped() {
      if (state.kind !== 'stopped' || !state.ended) return;
      const toSignup = state.reason === 'incomplete' || state.reason === 'restart';
      setState({ kind: 'signed-out', ...(toSignup && { signup: true }) });
    },

    /** 로그인이 필요한 API는 모두 이 함수로 부른다. */
    call<T>(
      request: (accessToken: string) => Promise<ApiResult<T>>,
      options?: CallOptions,
    ): Promise<MemberResult<T>> {
      return tokens.call(request, options);
    },

    allowRenewal: tokens.allowRenewal,
  };
}
