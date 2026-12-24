import type { Login } from '../../../contracts/generated/member';
import type { ApiResult } from './result';

/** 어느 로그인인지 가리키는 값. userId는 문서의 U, sessionId는 S다. */
export type LoginOwner = { userId: string; sessionId: string };

/**
 * 가입이나 비밀번호 찾기가 어디까지 왔는지. verified: 인증번호 확인을 마침,
 * submitting: 마지막 요청(가입 03, 찾기 A4)을 보냈고 결과를 아직 모름
 */
export type PendingStep =
  | 'signup-verified'
  | 'signup-submitting'
  | 'reset-verified'
  | 'reset-submitting';

/**
 * 휴대폰의 보호 저장소에 두는 값. 접근 토큰은 메모리에만 둔다.
 * 가입이나 찾기를 마칠 때까지 pending이 있다. 한 덩어리로 저장하므로 어느 로그인의 것인지 어긋나지 않는다.
 */
export type SavedLogin = LoginOwner & { refreshToken: string; pending?: PendingStep };

/** dropped: 로그인이 없거나 끝내는 중이라 보내지 않았거나, 그사이 로그인이 바뀌어 응답을 버렸다. */
export type MemberResult<T> = ApiResult<T> | { kind: 'dropped' };

/** gone: 갱신도 SESSION_INVALID라서 로그인이 끝난 것이 확실하다. */
export type SendResult<T> = MemberResult<T> | { kind: 'gone' };

type Request<T> = (accessToken: string) => Promise<ApiResult<T>>;

/** automatic: 저절로 되풀이될 수 있는 조회. A5의 답을 잃은 뒤에는 A5를 다시 보내지 않는다. */
export type CallOptions = { automatic?: boolean };

type Options = {
  store: {
    readLogin(): Promise<SavedLogin | null>;
    writeLogin(login: SavedLogin | null): Promise<void>;
  };
  refresh(refreshToken: string): Promise<ApiResult<Login>>;
  /** 로그인이 끝난 것을 확인하고 이 폰의 자료를 지운 뒤 부른다. */
  onGone(): void;
};

/**
 * 토큰을 보관하고, 401이면 한 번 갱신해 다시 보내는 곳. 401 처리는 앱에서 여기에만 있다.
 * 스프링으로 치면 토큰을 붙이고 갱신하는 RestClient 인터셉터다.
 */
export function createAuthTokens({ store, refresh, onGone }: Options) {
  let login: (SavedLogin & { accessToken?: string }) | null = null;
  let stopped = false;
  /** 마지막 A5의 답을 잃었다. 서버가 처리했다면 같은 갱신 토큰을 또 보낼 때 로그인이 끝난다. */
  let renewalLost = false;
  let renewing: Promise<SendResult<never> | null> | null = null;

  const isCurrent = (owner: LoginOwner) =>
    login?.userId === owner.userId && login.sessionId === owner.sessionId;

  /** 여러 요청이 함께 만료를 만나도 A5는 하나만 보내고 모두 그 결과를 기다린다. 성공하면 null이다. */
  function renew() {
    renewing ??= renewOnce().finally(() => {
      renewing = null;
    });
    return renewing;
  }

  async function renewOnce(): Promise<SendResult<never> | null> {
    if (!login) return { kind: 'dropped' };
    const { accessToken: _, ...saved } = login;
    const result = await refresh(saved.refreshToken);
    renewalLost = result.kind === 'no-response' || result.kind === 'unexpected-response';
    if (isSessionInvalid(result)) return { kind: 'gone' };
    if (result.kind !== 'success') return result;

    // 저장에 실패해도 이미 쓴 갱신 토큰을 다시 보내지 않게 메모리에는 새것을 먼저 둔다.
    const renewed = { ...saved, refreshToken: result.data.refreshToken };
    login = renewed;
    try {
      await store.writeLogin(renewed);
    } catch {
      console.warn('새 로그인 정보를 저장하지 못했어요.');
      return { kind: 'no-response', reason: 'network' };
    }
    login = { ...renewed, accessToken: result.data.accessToken };
    return null;
  }

  async function send<T>(
    request: Request<T>,
    isAllowed: () => boolean,
    automatic = false,
  ): Promise<SendResult<T>> {
    const used = login?.accessToken;
    if (used) {
      const result = await request(used);
      if (!isAllowed()) return { kind: 'dropped' };
      if (!isSessionInvalid(result)) return result;
    }
    // 기다리는 동안 다른 요청이 갱신을 마쳤으면 그 토큰을 쓴다.
    if (!login?.accessToken || login.accessToken === used) {
      if (automatic && renewalLost) return { kind: 'no-response', reason: 'network' };
      const failure = await renew();
      if (!isAllowed()) return { kind: 'dropped' };
      if (failure) return failure;
    }
    if (!login?.accessToken) return { kind: 'dropped' };
    const result = await request(login.accessToken);
    return isAllowed() ? result : { kind: 'dropped' };
  }

  return {
    async load() {
      login = await store.readLogin();
    },

    /** 지금 로그인한 계정과 세션. 조회 결과를 로그인별로 나눌 때도 쓴다. */
    current(): LoginOwner | null {
      return login && { userId: login.userId, sessionId: login.sessionId };
    },

    /** 로그인(A3)이나 인증번호 확인(A2)에 성공한 값을 저장한 뒤 쓰기 시작한다. */
    async begin(data: Login, pending?: PendingStep) {
      const saved: SavedLogin = {
        userId: data.authUserId,
        sessionId: data.sessionId,
        refreshToken: data.refreshToken,
        ...(pending && { pending }),
      };
      await store.writeLogin(saved);
      login = { ...saved, accessToken: data.accessToken };
      stopped = false;
      renewalLost = false;
    },

    /** 가입이나 찾기 도중의 로그인이면 어디까지 왔는지 */
    pendingStep: () => login?.pending,

    /** 도중 기록을 저장한다. 저장하지 못하면 단계를 바꾸지 않고 오류를 낸다. undefined는 마쳤다는 뜻이다. */
    async setPendingStep(pending: PendingStep | undefined) {
      if (!login) return;
      const { userId, sessionId, refreshToken, accessToken } = login;
      const saved = { userId, sessionId, refreshToken, ...(pending && { pending }) };
      await store.writeLogin(saved);
      login = { ...saved, accessToken };
    },

    /** 사용자가 다시 읽거나 망이 바뀌었다. 저절로 되풀이되는 조회도 A5를 다시 보낼 수 있다. */
    allowRenewal() {
      renewalLost = false;
    },

    /** 로그인이 필요한 호출은 모두 이 함수를 거친다. */
    async call<T>(
      request: Request<T>,
      { automatic }: CallOptions = {},
    ): Promise<MemberResult<T>> {
      const owner = login;
      if (!owner || stopped) return { kind: 'dropped' };
      const result = await send(request, () => !stopped && isCurrent(owner), automatic);
      if (result.kind !== 'gone') return result;

      login = null;
      // 지우지 못해도 끝난 로그인이라 다음에 켤 때 다시 SESSION_INVALID로 지워진다.
      await store.writeLogin(null).catch(() => console.warn('끝난 로그인을 지우지 못했어요.'));
      onGone();
      return { kind: 'dropped' };
    },

    /** 로그아웃이나 탈퇴를 시작하면 call을 막는다. */
    stop() {
      stopped = true;
    },
    allow() {
      stopped = false;
    },

    /**
     * 막힌 동안에도 보내는 로그아웃(E1)과 탈퇴(34) 전용 호출. 이미 끝난 세션이면 gone이고, call과 달리
     * 이 폰의 자료를 지우지 않는다. 무엇을 지울지는 부른 쪽이 정한다.
     */
    async sendLast<T>(request: Request<T>): Promise<SendResult<T>> {
      // 진행 중인 갱신이 있으면 마친 뒤 보낸다. 늦은 갱신이 지운 자료를 되살리지 않게 한다.
      await renewing;
      const owner = login;
      if (!owner) return { kind: 'gone' };
      const result = await send(request, () => isCurrent(owner));
      return isSessionInvalid(result) ? { kind: 'gone' } : result;
    },

    /** 로그아웃이나 탈퇴를 마친 뒤 이 폰의 로그인 자료를 지운다. */
    async clear() {
      await store.writeLogin(null);
      login = null;
      stopped = false;
    },
  };
}

function isSessionInvalid(result: SendResult<unknown>): boolean {
  return result.kind === 'rejected' && result.code === 'SESSION_INVALID';
}
