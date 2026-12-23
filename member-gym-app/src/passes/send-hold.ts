import type { UseQueryResult } from '@tanstack/react-query';

import type { MyCenters, PassList } from '../../../contracts/generated/member';
import type { LoginOwner } from '../api/auth-tokens';
import { isSameOffer } from '../classes/class-offer';
import { commands } from '../commands/current-commands';
import { memberQueries, queryClient } from '../queries/app-queries';
import { ACCESS_LOST } from '../queries/member-queries';
import { refusalOf, type HoldOffer, type HoldRefusal, type Latest } from './hold-offer';

type Request = {
  owner: LoginOwner;
  centerId: string;
  passId: string;
  /** 회원이 확인창에서 확정한 내용 */
  offer: HoldOffer;
  /** 새로 읽은 것으로 확인창의 내용을 다시 만든다. 더 할 수 없으면 null이다. */
  rebuild: (latest: NonNullable<Latest>) => HoldOffer | null;
  explain: (code: string, latest: Latest) => HoldRefusal;
  centers: UseQueryResult<MyCenters>;
  passes: UseQueryResult<PassList | typeof ACCESS_LOST>;
};

export type HoldResult =
  | { kind: 'done'; refreshed: boolean }
  | { kind: 'refused'; refusal: HoldRefusal }
  /** 로그인이 바뀌어 더 따라가지 않는다. */
  | { kind: 'dropped' };

/**
 * 홀딩 변경 하나를 보낸다. 보내기 직전에 09와 17을 새로 읽어, 회원이 확인한 내용 그대로일 때만 보낸다.
 */
export async function sendHold({
  owner,
  centerId,
  passId,
  offer,
  rebuild,
  explain,
  centers,
  passes,
}: Request): Promise<HoldResult> {
  const pressedAt = Date.now();
  const [freshCenters, freshPasses] = await Promise.all([centers.refetch(), passes.refetch()]);
  const fresh =
    freshCenters.isSuccess && freshPasses.isSuccess
      ? toLatest(centerId, freshCenters.data, freshPasses.data)
      : null;
  if (!fresh || fresh.closed || !isSameOffer(offer, rebuild(fresh))) {
    return { kind: 'refused', refusal: explain('STATE_CHANGED', fresh) };
  }

  const hold = { centerId, passId, warned: offer.warned };
  const outcome = await commands.run(owner, offer.action, { hold, pressedAt });
  if (outcome.kind === 'done') return { kind: 'done', refreshed: outcome.refreshed };
  // 거절되면 공통 방법이 이미 다시 읽었다.
  const latest =
    'refreshed' in outcome && outcome.refreshed
      ? toLatest(
          centerId,
          queryClient.getQueryData(memberQueries.centers(owner).queryKey),
          queryClient.getQueryData(memberQueries.passes(owner, centerId).queryKey),
        )
      : null;
  const { operation } = offer.action;
  const refusal = refusalOf(operation, outcome, (code) => explain(code, latest));
  return refusal ? { kind: 'refused', refusal } : { kind: 'dropped' };
}

function toLatest(
  centerId: string,
  centers: MyCenters | undefined,
  passes: PassList | typeof ACCESS_LOST | undefined,
): Latest {
  const center = centers?.active.find((item) => item.centerId === centerId);
  if (!centers || !center || !passes || passes === ACCESS_LOST) return null;
  return { passes, closed: !center.canManageHolds, today: centers.today };
}
