import type { MemberCommand, MemberQueryResult } from '../../../contracts/generated/member';
import type { LoginOwner, MemberResult } from '../api/auth-tokens';
import type { ApiResult } from '../api/result';

/**
 * 앱이 보내는 변경 요청. X8이 받는 모양(동작, 센터, 요청 키, 입력) 그대로라 결과 확인에도 이 값을 쓴다.
 * 새 변경을 만들 때 여기에 동작 이름을 더하고 api/commands.ts에 보내는 법을 적는다.
 */
export type Command = Extract<
  MemberCommand,
  {
    operation:
      | 'update_profile'
      | 'request_join'
      | 'cancel_join'
      | 'delete_rejected_join'
      | 'reorder_centers'
      | 'disconnect_center'
      | 'book_class'
      | 'cancel_booking'
      | 'join_waitlist'
      | 'cancel_wait'
      | 'create_hold'
      | 'cancel_hold'
      | 'end_hold';
  }
>;

/** 요청 키를 붙이기 전의 변경 요청 */
export type Action = Command extends infer C ? (C extends Command ? Omit<C, 'requestId'> : never) : never;

/**
 * 예약과 대기(22~25)의 수업. 이 요청의 입력에는 센터가 없고 취소에는 수업도 없어서, 어느 화면의 일인지
 * 알도록 앱이 따로 적어 둔다. 서버에는 보내지 않는다.
 */
export type Lesson = {
  centerId: string;
  classId: string;
  /** 회원이 확인창에서 되돌릴 수 없다는 안내(취소 불가, 재예약 불가)를 보았는지 */
  warned: boolean;
};

/** 홀딩(19~21)의 수강권. Lesson처럼 앱이 따로 적어 두고 서버에는 보내지 않는다. */
export type HoldPass = {
  centerId: string;
  passId: string;
  /** 회원이 확인창에서 오늘 시작하는 홀딩은 취소할 수 없다는 안내를 보았는지 */
  warned: boolean;
};

/**
 * 결과를 아직 모르는 요청. 휴대폰의 보호 저장소에도 이 모양으로 둔다.
 * pressedAt은 회원이 누른 시각(폰 시계)이다. 이 값이 없던 때의 기록은 오래된 것으로 본다.
 */
export type SavedCommand = LoginOwner & {
  command: Command;
  pressedAt?: number;
  lesson?: Lesson;
  hold?: HoldPass;
};

/**
 * sending: 처음 보내고 답을 기다리는 중, checking: 답을 잃어 결과를 확인하는 중,
 * waiting: 잠시 뒤 저절로 다시 확인함, unknown: 서버도 결과를 몰라서 기다리는 중
 */
export type Phase = 'sending' | 'checking' | 'waiting' | 'unknown';

/** unsure는 결과를 한 번 물어도 알지 못했는지다. 그 뒤로는 다시 묻는 동안에도 참이다. */
export type PendingCommand = {
  command: Command;
  phase: Phase;
  unsure: boolean;
  lesson?: Lesson;
  hold?: HoldPass;
};

/** refreshed는 결과를 안 뒤 관련 화면의 내용을 새로 읽는 데 성공했는지다. */
export type Outcome =
  | { kind: 'done'; refreshed: boolean }
  /** 서버가 분명히 거절했다. 바뀐 것이 없다. */
  | { kind: 'rejected'; code: string; refreshed: boolean }
  /** 서버에 기록이 없고, 누른 지 오래되어 다시 보내지 않았다. */
  | { kind: 'expired'; refreshed: boolean }
  /** 결과를 확인할 권한이 없다. 다시 확인하지도 보내지도 않는다. */
  | { kind: 'denied'; refreshed: boolean }
  /** 이미 같은 대상의 요청이 진행 중이거나, 로그인이 끝나 더 따라가지 않는다. */
  | { kind: 'dropped' };

type Result =
  | { kind: 'done' }
  | { kind: 'rejected'; code: string }
  | { kind: 'expired' }
  | { kind: 'denied' };

type Entry = SavedCommand & {
  phase: Phase;
  unsure?: boolean;
  settled?: boolean;
  /** 연결 끊기를 보냈더니 이미 끊긴 센터라고 했다. 내가 끊은 것인지는 X8로 안다. */
  denied?: boolean;
};

type Options = {
  store: {
    read(): Promise<SavedCommand[] | null>;
    write(commands: SavedCommand[] | null): Promise<void>;
  };
  /**
   * session.call. 결과 확인은 회원이 누른 변경의 이어짐이라 저절로 되풀이해도 automatic을 주지 않는다.
   * 주면 토큰 갱신(A5)의 답을 한 번 잃은 뒤 만료된 토큰으로 401만 받으며 끝나지 않는다.
   */
  call<T>(request: (accessToken: string) => Promise<ApiResult<T>>): Promise<MemberResult<T>>;
  api: {
    send(accessToken: string, command: Command): Promise<ApiResult<unknown>>;
    /** X8 */
    findResult(accessToken: string, command: Command): Promise<ApiResult<MemberQueryResult>>;
    /** 서버에 기록이 없는 요청을 다시 보내도 되는지. 안 되면 서버의 거절과 같은 모양으로 답한다. */
    checkResend(
      accessToken: string,
      command: Command,
      lesson?: Lesson,
      hold?: HoldPass,
    ): Promise<ApiResult<unknown>>;
  };
  /** 결과를 안 뒤 관련 조회를 다시 읽는다. done은 처리됐는지다. 읽지 못했으면 false로 답한다. */
  refresh(
    owner: LoginOwner,
    command: Command,
    done: boolean,
    lesson?: Lesson,
    hold?: HoldPass,
  ): Promise<boolean>;
  /** 저절로 다시 확인해도 되는 때인지. 끊겼거나 앱이 뒤에 있으면 false다. */
  isActive(): boolean;
  newRequestId(): string;
};

/** 효과가 없다고 답한 일시 오류(TEMPORARILY_UNAVAILABLE)만 이만큼 다시 보낸다. */
const RETRY_COUNT = 2;
const RETRY_EVERY_MS = 1_000;
/** 결과를 저절로 다시 확인하는 간격 */
const CHECK_EVERY_MS = 3_000;
const UNKNOWN_CHECK_EVERY_MS = 10_000;
/** 누른 지 이만큼 지난 요청은 보내지 않는다. 그사이 회원의 마음이 바뀌었을 수 있다. */
const SEND_WITHIN_MS = 10 * 60_000;

/** 폰 시계가 뒤로 가서 지난 시간이 음수여도 보내지 않는다. */
function canStillSend({ pressedAt }: SavedCommand) {
  if (pressedAt === undefined) return false;
  const elapsed = Date.now() - pressedAt;
  return elapsed >= 0 && elapsed < SEND_WITHIN_MS;
}

/**
 * 같은 대상에는 한 번에 하나만 보낸다. 예약과 대기는 수업 하나, 홀딩은 수강권 하나, 나머지는 센터 하나가 대상이고,
 * 둘 다 없는 순서 저장과 프로필 저장은 동작끼리만 겹치지 않으면 된다.
 */
const targetOf = (
  { centerId, operation }: Pick<Command, 'centerId' | 'operation'>,
  { lesson, hold }: Pick<SavedCommand, 'lesson' | 'hold'>,
) => lesson?.classId ?? hold?.passId ?? centerId ?? operation;

/**
 * 서버의 자료를 바꾸는 요청을 보내고 결과를 끝까지 확인하는 곳. 규칙은 docs/member-app/screen-flows.md의
 * "일반 변경"이다. 한 동작에 요청 키(requestId) 하나를 붙이고, 답을 잃으면 다시 보내기 전에 그 키로
 * 결과부터 묻는다(X8). 서버는 키를 기억해서 같은 키의 요청을 두 번 처리하지 않는다.
 */
export function createCommands({
  store,
  call,
  api,
  refresh,
  isActive,
  newRequestId,
}: Options) {
  let entries: Entry[] = [];
  let pending: PendingCommand[] = [];
  let saving: Promise<void> = Promise.resolve();
  let loading: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  const sleepers = new Set<() => void>();

  function update() {
    pending = entries.map(({ command, phase, unsure = false, lesson, hold }) => ({
      command,
      phase,
      unsure,
      lesson,
      hold,
    }));
    listeners.forEach((listener) => listener());
  }

  /** 결과를 모르는 요청만 순서대로 저장한다. 저장하지 못해도 앱이 켜져 있는 동안은 메모리의 것으로 확인한다. */
  function save() {
    const unsettled = entries
      .filter(({ settled }) => !settled)
      .map(({ userId, sessionId, command, pressedAt, lesson, hold }) => ({
        userId,
        sessionId,
        command,
        pressedAt,
        lesson,
        hold,
      }));
    saving = saving
      .then(() => store.write(unsettled.length > 0 ? unsettled : null))
      .catch(() => console.warn('보낸 요청을 저장하지 못했어요.'));
    return saving;
  }

  const isAlive = (entry: Entry) => entries.includes(entry);

  function setPhase(entry: Entry, phase: Phase) {
    entry.phase = phase;
    if (phase === 'waiting' || phase === 'unknown') entry.unsure = true;
    update();
  }

  /** ms가 지나고 앱이 앞에 있고 연결돼 있을 때까지 기다린다. wakeUp이 부르면 먼저 끝난다. */
  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        sleepers.delete(finish);
        resolve();
      };
      const timer = setTimeout(() => {
        if (isActive()) finish();
      }, ms);
      sleepers.add(finish);
    });

  /** 한 번 보낸다. null이면 결과를 모르고, busy면 서버가 일시 오류로 아무 일도 하지 않았다. */
  async function send(entry: Entry): Promise<Result | 'busy' | null> {
    for (let retried = 0; ; retried += 1) {
      // 토큰을 갱신하거나 앱이 뒤에 있는 사이에도 시간이 지나므로 보내기 직전에 본다.
      const result = await call(async (token) =>
        canStillSend(entry)
          ? await api.send(token, entry.command)
          : ({ kind: 'no-response', reason: 'timeout' } as const),
      );
      if (result.kind === 'success') return { kind: 'done' };
      if (result.kind !== 'rejected') return null;
      // 통신 라이브러리가 답을 잃은 요청을 스스로 다시 보내면, 이미 끊긴 센터라 처음 성공 대신 이 거절이 온다.
      if (entry.command.operation === 'disconnect_center' && result.code === 'ACCESS_DENIED') {
        entry.denied = true;
        return null;
      }
      if (result.code !== 'TEMPORARILY_UNAVAILABLE') return finalRejection(result);
      if (retried === RETRY_COUNT) return 'busy';
      await new Promise((resolve) => setTimeout(resolve, RETRY_EVERY_MS));
      if (!isAlive(entry)) return null;
    }
  }

  /**
   * 원래 요청의 결과를 묻는다. 서버에 기록이 없다고 하면(UNKNOWN) 처리하지 않았다고 단정하지 않고,
   * 지금도 할 수 있는 일인지 확인한 뒤 같은 키와 입력으로 다시 보낸다. 이미 처리됐다면 서버가 그 결과를 준다.
   * 누른 지 10분이 지났으면 다시 보내지 않고 끝낸다.
   */
  async function check(entry: Entry): Promise<Result | 'unknown' | null> {
    const found = await call((token) => api.findResult(token, entry.command));
    if (found.kind === 'rejected' && found.status === 403) return { kind: 'denied' };
    if (found.kind !== 'success') return null;
    if (found.data.state === 'DONE') return { kind: 'done' };

    if (!isAlive(entry)) return null;
    // 내가 끊은 기록이 없으니 다른 곳에서 먼저 끊긴 것이다.
    if (entry.denied) return { kind: 'denied' };
    if (!canStillSend(entry)) return { kind: 'expired' };
    const allowed = await call((token) =>
      api.checkResend(token, entry.command, entry.lesson, entry.hold),
    );
    if (allowed.kind === 'rejected') return finalRejection(allowed) ?? 'unknown';
    if (allowed.kind !== 'success' || !isAlive(entry)) return 'unknown';
    const sent = await send(entry);
    return sent === 'busy' || sent === null ? 'unknown' : sent;
  }

  async function follow(entry: Entry, resumed: boolean): Promise<Outcome> {
    let result: Result | null = null;
    if (!resumed) {
      const sent = await send(entry);
      result = sent === 'busy' ? { kind: 'rejected', code: 'TEMPORARILY_UNAVAILABLE' } : sent;
    }
    while (!result) {
      if (!isAlive(entry)) return { kind: 'dropped' };
      setPhase(entry, 'checking');
      const checked = await check(entry);
      if (!isAlive(entry)) return { kind: 'dropped' };
      if (checked && checked !== 'unknown') {
        result = checked;
        break;
      }
      setPhase(entry, checked ?? 'waiting');
      await pause(checked === 'unknown' ? UNKNOWN_CHECK_EVERY_MS : CHECK_EVERY_MS);
    }
    if (!isAlive(entry)) return { kind: 'dropped' };

    entry.settled = true;
    await save();
    // 새 내용이 보일 때까지는 진행 중으로 둔다. 먼저 풀면 이미 끝난 일의 버튼이 잠깐 다시 눌린다.
    const refreshed = await refresh(
      entry,
      entry.command,
      result.kind === 'done',
      entry.lesson,
      entry.hold,
    );
    entries = entries.filter((other) => other !== entry);
    update();
    return { ...result, refreshed };
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getPending: () => pending,

    /**
     * 회원이 확정한 변경 하나를 보낸다. 결과가 분명해질 때까지 끝나지 않으며, 그동안의 모습은 getPending으로 본다.
     * 화면을 떠나도 계속 확인한다. 예약과 대기는 lesson을, 홀딩은 hold를 함께 준다. pressedAt은 누른 뒤 보내기 전에
     * 다른 확인을 거쳤을 때의 누른 시각이다.
     */
    async run(
      owner: LoginOwner,
      action: Action,
      {
        lesson,
        hold,
        pressedAt = Date.now(),
      }: { lesson?: Lesson; hold?: HoldPass; pressedAt?: number } = {},
    ): Promise<Outcome> {
      const target = targetOf(action, { lesson, hold });
      if (entries.some((entry) => targetOf(entry.command, entry) === target)) {
        return { kind: 'dropped' };
      }
      const command = { ...action, requestId: newRequestId() } as Command;
      const entry: Entry = { ...owner, command, pressedAt, lesson, hold, phase: 'sending' };
      entries = [...entries, entry];
      update();
      // 답을 받기 전에 앱이 꺼져도 다음에 켤 때 확인하도록 보내기 전에 적는다.
      await loading;
      await save();
      if (!isAlive(entry)) return { kind: 'dropped' };
      return await follow(entry, false);
    },

    /** 로그인이 확인되면 부른다. 앱이 꺼지기 전에 결과를 모르던 요청을 이어서 확인한다. */
    resume({ userId, sessionId }: LoginOwner) {
      loading = (async () => {
        // 다른 로그인에서 보낸 것은 확인할 수 없어 버린다.
        const saved = (await store.read().catch(() => null)) ?? [];
        const resumed = saved
          .filter((item) => item.userId === userId && item.sessionId === sessionId)
          .map((item): Entry => ({ ...item, phase: 'checking' }));
        entries = [...resumed, ...entries];
        if (saved.length > 0) void save();
        update();
        for (const entry of resumed) void follow(entry, true);
      })();
      return loading;
    },

    /** 로그인이 끝나면 부른다. 더 따라가지 않고 저장한 것도 지운다. */
    forget() {
      entries = [];
      wakeUp();
      update();
      return save();
    },

    wakeUp,
  };

  /** 기다리던 확인을 바로 한다. “결과 확인”을 눌렀거나, 연결이나 앱이 돌아왔을 때 부른다. */
  function wakeUp() {
    for (const finish of [...sleepers]) finish();
  }
}

/** 처리하지 않은 것이 분명한 거절인지. 키 충돌과 서버 내부 오류는 원래 요청의 결과를 확인해야 한다. */
function finalRejection({ status, code }: { status: number; code: string }): Result | null {
  return status < 500 && code !== 'REQUEST_CONFLICT' ? { kind: 'rejected', code } : null;
}
