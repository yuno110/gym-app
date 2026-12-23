import type { RefObject } from 'react';
import type { HostInstance } from 'react-native';

import { BulletList, WarningItem } from '../components/bullet-list';
import { ConfirmDialog } from '../components/confirm-dialog';
import { Notice } from '../components/notice';
import type { HoldOffer } from './hold-offer';

type Props = {
  offer: HoldOffer;
  visible: boolean;
  busy: boolean;
  offline: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  returnFocusRef?: RefObject<HostInstance | null>;
};

/** 홀딩을 신청하거나 취소하거나 끝내기 전의 확인창 */
export function HoldDialog({ offer, offline, ...dialog }: Props) {
  return (
    <ConfirmDialog
      {...dialog}
      title={offer.title}
      confirmLabel={offer.confirmLabel}
      danger={offer.danger}
      confirmDisabled={offline}
    >
      {offline && (
        <Notice
          kind="warn"
          title="인터넷에 연결되어 있지 않아요"
          description="연결되면 다시 시도해 주세요."
        />
      )}
      {offer.warning && <WarningItem>{offer.warning}</WarningItem>}
      <BulletList muted items={offer.items} />
    </ConfirmDialog>
  );
}
