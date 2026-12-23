import {
  cancelJoin,
  deleteRejectedJoin,
  disconnectCenter,
  getCommandResult,
  reorderCenters,
  requestJoin,
  type MemberQueryResult,
} from '../../../contracts/generated/member';
import type { Command } from '../commands/commands';
import { searchCenters } from './centers';
import { callApi } from './client';
import type { ApiResult } from './result';

/** 변경 요청 하나를 보낸다. 직접 부르지 않고 commands.run으로 부른다. */
export function send(auth: string, command: Command): Promise<ApiResult<unknown>> {
  const { requestId } = command;
  switch (command.operation) {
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
  }
}

/** X8. 보낸 요청을 서버가 처리했는지 묻는다. */
export function findResult(auth: string, body: Command): Promise<ApiResult<MemberQueryResult>> {
  return callApi((signal) => getCommandResult({ auth, body, signal }));
}

/** 신청은 센터가 지금도 새 등록을 받을 때만 다시 보낸다. 나머지는 서버의 판정에 맡긴다. */
export async function checkResend(auth: string, command: Command): Promise<ApiResult<unknown>> {
  if (command.operation !== 'request_join') return { kind: 'success', data: null };
  const result = await searchCenters(auth, '');
  if (result.kind !== 'success') return result;
  const center = result.data.find(({ centerId }) => centerId === command.centerId);
  if (center?.canRequestJoin) return result;
  return center
    ? { kind: 'rejected', status: 409, code: 'STATE_CHANGED', retryable: false }
    : { kind: 'rejected', status: 403, code: 'ACCESS_DENIED', retryable: false };
}
