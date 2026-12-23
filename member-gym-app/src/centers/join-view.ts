import type { CenterSearch } from '../../../contracts/generated/member';
import type { Outcome, Phase } from '../commands/commands';

/** 검색(05)의 센터 한 곳 */
export type FoundCenter = CenterSearch[number];

/** 상세 화면의 하단 버튼. 이미 등록했거나 기다리는 중이라는 안내가 새 등록을 받지 않는다는 안내보다 먼저다. */
export function getJoinButton({ status, canRequestJoin }: FoundCenter): {
  label: string;
  disabledReason?: string;
} {
  if (status === 'active') return { label: '센터 등록', disabledReason: '이미 등록된 센터예요' };
  if (status === 'pending') {
    return { label: '승인 대기 중', disabledReason: '센터에서 승인하면 이용할 수 있어요' };
  }
  if (!canRequestJoin) {
    return { label: '센터 등록', disabledReason: '지금은 새 등록을 받지 않아요' };
  }
  return { label: status === 'rejected' ? '다시 신청' : '센터 등록' };
}

type NoticeText = { kind: 'info' | 'warn'; title: string; description?: string };

/** 결과를 모르는 신청의 안내. 처음 보내는 동안은 동의 시트가 진행 중임을 보인다. */
export function getCheckingNotice(phase: Phase): NoticeText | null {
  const title = '신청 결과 확인 중';
  switch (phase) {
    case 'sending':
      return null;
    case 'checking':
      return { kind: 'info', title };
    case 'waiting':
      return { kind: 'info', title, description: '잠시 뒤에 자동으로 다시 확인해요.' };
    case 'unknown':
      return {
        kind: 'warn',
        title,
        description:
          '신청이 처리됐는지 아직 알 수 없어요. 다시 신청하지 말고 결과 확인을 눌러 주세요.',
      };
  }
}

/** 상세 화면 위의 안내. 신청하지 못했으면 그 까닭을 최신 상태에 맞춰 먼저 알린다. */
export function getDetailNotices(center: FoundCenter, notApplied: boolean): NoticeText[] {
  const notices: NoticeText[] = [];
  if (notApplied && center.status === 'pending') {
    notices.push(stateChanged);
  } else if (notApplied && center.status !== 'active') {
    notices.push({
      kind: 'warn',
      title: '신청되지 않았어요',
      description: '센터에 내 정보를 보내지 않았어요.',
    });
  }
  if (center.status === 'rejected') {
    notices.push({
      kind: 'info',
      title: '이전 신청이 거절됐어요',
      ...(center.canRequestJoin && { description: '다시 신청할 수 있어요.' }),
    });
  }
  return notices;
}

const stateChanged: NoticeText = {
  kind: 'info',
  title: '신청 상태가 바뀌었어요',
  description: '최신 상태로 다시 보여 드려요.',
};

export const resultDenied: NoticeText = {
  kind: 'warn',
  title: '이 신청의 결과를 확인할 수 없어요',
  description: '내 센터 정보를 다시 불러올게요.',
};

/** 신청 카드의 취소(07)나 지우기(08)가 끝난 뒤의 안내. 잘됐으면 없다. */
export function getCardNotice(
  operation: 'cancel_join' | 'delete_rejected_join',
  outcome: Outcome,
): NoticeText | null {
  if (outcome.kind === 'denied') return resultDenied;
  if (outcome.kind !== 'rejected' && outcome.kind !== 'expired') return null;
  if (outcome.kind === 'rejected' && outcome.code !== 'TEMPORARILY_UNAVAILABLE') {
    return stateChanged;
  }
  return {
    kind: 'warn',
    title:
      operation === 'cancel_join' ? '신청을 취소하지 못했어요' : '거절된 신청을 지우지 못했어요',
    description: '잠시 뒤에 다시 시도해 주세요.',
  };
}
