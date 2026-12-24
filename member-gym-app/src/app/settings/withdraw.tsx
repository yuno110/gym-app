import { useRouter } from 'expo-router';

import { BulletList } from '../../components/bullet-list';
import { Button } from '../../components/button';
import { Card } from '../../components/card';
import { BackBar, Screen } from '../../components/screen';
import { useOffline } from '../../session/use-offline';

/** docs/member-app/copy.md의 F9-09~F9-16(K16) */
const effects = [
  '모든 폰에서 로그인이 끝나요.',
  '알림 내역과 앱 설정, 승인 대기 중인 센터 신청이 지워져요.',
  '취소 마감 전인 예약과 대기는 취소되고 횟수가 복구돼요.',
  '취소 마감이 지난 예약은 남아요. 수업에 오지 않으면 결석으로 기록돼요.',
  '남은 수강권은 센터에 보관되지만 탈퇴한 동안에는 쓸 수 없어요. 기간과 홀딩은 그대로 흘러요.',
  '환불은 센터에 문의해 주세요.',
  '센터에는 회원 기록과 이용 기록이 남아요.',
  '다시 가입해도 예전 기록은 센터가 확인한 뒤에 이어져요.',
];

/** 서비스 탈퇴 1. 무엇이 지워지고 남는지 알리고 계속할지 고르게 한다. */
export default function WithdrawScreen() {
  const router = useRouter();
  const { offline } = useOffline();
  return (
    <Screen
      title="서비스 탈퇴"
      bar={<BackBar onPress={() => router.back()} />}
      footer={
        <>
          <Button large label="계속 이용하기" onPress={() => router.back()} />
          <Button
            large
            kind="secondary"
            label="탈퇴"
            disabledReason={offline ? '연결되면 탈퇴할 수 있어요' : undefined}
            onPress={() => router.push('/settings/withdraw-password')}
          />
        </>
      }
    >
      <Card>
        <BulletList items={effects} />
      </Card>
    </Screen>
  );
}
