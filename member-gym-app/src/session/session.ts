import type { Login, SignupStatus } from '../../../contracts/generated/member';
import {
  createAuthTokens,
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
  /** 확인하지 못했다. 저장한 자료는 그대로다. */
  | { kind: 'hold' }
  | { kind: 'signed-out'; notice?: 'gone' | 'not-allowed' }
  /** 가입을 마치지 않은 계정. ended가 되면 로그인 화면으로 갈 수 있다. */
  | { kind: 'incomplete'; ended: boolean }
  | ({ kind: 'signed-in' } & LoginOwner)
  | { kind: 'logging-out' };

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
      if (owner) await checkMember();
      else setState({ kind: 'signed-out' });
    } catch {
      console.warn('로그인 상태를 확인하지 못했어요.');
      setState({ kind: 'hold' });
    }
  }

  /** 02로 가입을 마친 회원인지 확인한다. 접근 토큰이 없으면 이 호출이 A5부터 보낸다. */
  async function checkMember() {
    const result = await tokens.call((accessToken) => api.signupStatus(accessToken));
    // 로그인이 끝난 것으로 확인돼 이미 로그인 화면으로 갔다.
    if (result.kind === 'dropped') return;

    if (result.kind === 'success' && result.data.registered === true) {
      const owner = tokens.current();
      if (owner) setState({ kind: 'signed-in', ...owner });
    } else if (result.kind === 'success' && result.data.registered === false) {
      setState({ kind: 'incomplete', ended: false });
      await end({ kind: 'incomplete', ended: true });
    } else if (result.kind === 'rejected' && result.code === 'ACCESS_DENIED') {
      await end({ kind: 'signed-out', notice: 'not-allowed' });
    } else {
      setState({ kind: 'hold' });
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
        return setState({ kind: 'hold' });
      }
      await tokens.clear();
      await store.writeEnding(null);
      ending = null;
      setState(next);
    } catch {
      console.warn('로그아웃을 마치지 못했어요.');
      // 종료 의사도 저장하지 못했으면 시작하지 않은 것이다.
      if (!ending) tokens.allow();
      setState({ kind: 'hold' });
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

    /** 가입 미완료 안내에서 로그인 화면으로 간다. */
    leaveIncomplete() {
      if (state.kind === 'incomplete' && state.ended) setState({ kind: 'signed-out' });
    },

    /** 로그인이 필요한 API는 모두 이 함수로 부른다. */
    call<T>(request: (accessToken: string) => Promise<ApiResult<T>>): Promise<MemberResult<T>> {
      return tokens.call(request);
    },
  };
}
