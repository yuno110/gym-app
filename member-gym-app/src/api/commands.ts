import {
  bookClass,
  cancelBooking,
  cancelHold,
  cancelJoin,
  cancelWait,
  createHold,
  deleteRejectedJoin,
  disconnectCenter,
  endHold,
  getCommandResult,
  joinWaitlist,
  reorderCenters,
  requestJoin,
  updateProfile,
  type MemberQueryResult,
} from '../../../contracts/generated/member';
import { hasNewWarning } from '../classes/class-offer';
import type { Command, HoldPass, Lesson } from '../commands/commands';
import { listMyCenters, searchCenters } from './centers';
import { getClass } from './classes';
import { callApi } from './client';
import type { ApiResult } from './result';

/** 변경 요청 하나를 보낸다. 직접 부르지 않고 commands.run으로 부른다. */
export function send(auth: string, command: Command): Promise<ApiResult<unknown>> {
  const { requestId } = command;
  switch (command.operation) {
    // 04
    case 'update_profile': {
      const body = { ...command.input, requestId };
      return callApi((signal) => updateProfile({ auth, body, signal }));
    }
    // 06
    case 'request_join': {
      const path = { centerId: command.centerId };
      const body = { ...command.input, requestId };
      return callApi((signal) => requestJoin({ auth, path, body, signal }));
    }
    // 07
    case 'cancel_join': {
      const path = { centerId: command.centerId, ...command.input };
      return callApi((signal) => cancelJoin({ auth, path, body: { requestId }, signal }));
    }
    // 08
    case 'delete_rejected_join': {
      const path = { centerId: command.centerId, ...command.input };
      return callApi((signal) => deleteRejectedJoin({ auth, path, body: { requestId }, signal }));
    }
    // 10
    case 'reorder_centers': {
      const body = { ...command.input, requestId };
      return callApi((signal) => reorderCenters({ auth, body, signal }));
    }
    // 12
    case 'disconnect_center': {
      const path = { centerId: command.centerId };
      return callApi((signal) => disconnectCenter({ auth, path, body: { requestId }, signal }));
    }
    // 22
    case 'book_class': {
      const body = { ...command.input, requestId };
      return callApi((signal) => bookClass({ auth, body, signal }));
    }
    // 23
    case 'cancel_booking':
      return callApi((signal) =>
        cancelBooking({ auth, path: command.input, body: { requestId }, signal }),
      );
    // 24
    case 'join_waitlist': {
      const body = { ...command.input, requestId };
      return callApi((signal) => joinWaitlist({ auth, body, signal }));
    }
    // 25
    case 'cancel_wait':
      return callApi((signal) =>
        cancelWait({ auth, path: command.input, body: { requestId }, signal }),
      );
    // 19
    case 'create_hold': {
      const { passId, ...dates } = command.input;
      const body = { ...dates, requestId };
      return callApi((signal) => createHold({ auth, path: { passId }, body, signal }));
    }
    // 20
    case 'cancel_hold':
      return callApi((signal) =>
        cancelHold({ auth, path: command.input, body: { requestId }, signal }),
      );
    // 21
    case 'end_hold':
      return callApi((signal) =>
        endHold({ auth, path: command.input, body: { requestId }, signal }),
      );
  }
}

/** X8. 보낸 요청을 서버가 처리했는지 묻는다. */
export function findResult(auth: string, body: Command): Promise<ApiResult<MemberQueryResult>> {
  return callApi((signal) => getCommandResult({ auth, body, signal }));
}

const stateChanged = {
  kind: 'rejected',
  status: 409,
  code: 'STATE_CHANGED',
  retryable: false,
} as const;

/**
 * 신청은 센터가 지금도 새 등록을 받을 때만 다시 보낸다. 예약, 대기 신청과 예약 취소는 회원이 보지 못한
 * 취소 불가·재예약 불가 안내가 새로 생겼으면 보내지 않는다. 나머지는 서버의 판정에 맡긴다. 취소할 예약이
 * 이미 없으면(정지한 센터의 14는 STATE_CHANGED) 새로 알릴 것이 없다. 그대로 보내면, 처음 요청이 늦게라도
 * 처리됐을 때는 서버가 그 결과를 주고 아니면 거절한다. 홀딩 신청은 자정이 지나 오늘 시작하는 홀딩이 됐는데
 * 회원이 취소할 수 없다는 안내를 보지 못했으면 보내지 않는다.
 */
export async function checkResend(
  auth: string,
  command: Command,
  lesson?: Lesson,
  hold?: HoldPass,
): Promise<ApiResult<unknown>> {
  if (lesson && command.operation !== 'cancel_wait') {
    const result = await getClass(auth, lesson.classId);
    if (
      command.operation === 'cancel_booking' &&
      result.kind === 'rejected' &&
      result.code === 'STATE_CHANGED'
    ) {
      return { kind: 'success', data: null };
    }
    if (result.kind !== 'success') return result;
    return hasNewWarning(command, lesson, result.data) ? stateChanged : result;
  }
  if (command.operation === 'create_hold' && !hold?.warned) {
    const result = await listMyCenters(auth);
    if (result.kind !== 'success') return result;
    return command.input.startsOn === result.data.today ? stateChanged : result;
  }
  if (command.operation !== 'request_join') return { kind: 'success', data: null };
  const result = await searchCenters(auth, '');
  if (result.kind !== 'success') return result;
  const center = result.data.find(({ centerId }) => centerId === command.centerId);
  if (center?.canRequestJoin) return result;
  return center
    ? stateChanged
    : { kind: 'rejected', status: 403, code: 'ACCESS_DENIED', retryable: false };
}
