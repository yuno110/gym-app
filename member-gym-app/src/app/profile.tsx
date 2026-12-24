import { useQuery } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import type { MyProfile } from '../../../contracts/generated/member';
import { useCenters } from '../centers/centers-provider';
import { commands, usePendingCommands } from '../commands/current-commands';
import { Button } from '../components/button';
import { Notice } from '../components/notice';
import { BackBar, Screen } from '../components/screen';
import { useToast } from '../components/toast';
import { koreanToday } from '../dates/calendar';
import {
  checkProfile,
  getProfileNotice,
  isRefusedInput,
  PROFILE_TOO_YOUNG,
} from '../my/profile-form';
import { memberQueries } from '../queries/app-queries';
import { useBack } from '../session/use-back';
import { useOffline } from '../session/use-offline';
import { PersonalFields } from '../signup/personal-fields';
import type { PersonalInfo } from '../signup/signup-form';

/** 연 화면. 저장하면 거기로 돌아간다. */
type Opener = '/my' | '/settings/account';

/** 프로필 수정(04). 마이페이지나 설정의 로그인 정보에서 연다. */
export default function ProfileScreen() {
  const { owner } = useCenters();
  const { data: profile } = useQuery(memberQueries.profile(owner));
  const { from } = useLocalSearchParams<{ from?: string }>();
  const opener = from === 'account' ? '/settings/account' : '/my';
  // 연 화면에서 읽은 프로필로 연다. 주소로 바로 열어 아직 없으면 거기서 읽게 한다.
  return profile ? (
    <ProfileForm profile={profile} opener={opener} />
  ) : (
    <Redirect href={opener} />
  );
}

function ProfileForm({ profile, opener }: { profile: MyProfile; opener: Opener }) {
  const router = useRouter();
  const showToast = useToast();
  const { owner } = useCenters();
  const { offline } = useOffline();
  // 고치는 동안 프로필을 다시 읽어도 회원이 쓴 것을 덮지 않는다.
  const [info, setInfo] = useState<PersonalInfo>(() => {
    const { name, birthDate, gender } = profile;
    return { name, birthDate, gender };
  });
  const [refused, setRefused] = useState<string | null>(null);
  const [result, setResult] = useState<ReturnType<typeof getProfileNotice>>(null);
  const { errors, disabledReason } = checkProfile(info, koreanToday(), refused);
  const saving = usePendingCommands().find(({ command }) => command.operation === 'update_profile');
  // 답을 잃어 오래 걸리면 나갈 수 있다. 결과는 나간 뒤에도 계속 확인한다.
  const locked = saving?.phase === 'sending';
  useBack(locked ? () => {} : undefined);

  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

  async function save() {
    const { name, birthDate, gender } = info;
    if (!gender) return;
    setResult(null);
    const outcome = await commands.run(owner, {
      operation: 'update_profile',
      input: { name: name.trim(), birthDate, gender },
    });
    if (outcome.kind === 'done') {
      if (outcome.refreshed) showToast('프로필을 저장했어요');
      if (!onScreen.current) return;
      if (outcome.refreshed) router.back();
      else router.dismissTo({ pathname: opener, params: { saved: 'yes' } });
      return;
    }
    if (isRefusedInput(outcome)) setRefused(birthDate);
    setResult(getProfileNotice(outcome));
  }

  const notice = offline
    ? ({
        kind: 'warn',
        title: '인터넷에 연결되어 있지 않아요',
        description: '연결되면 다시 시도해 주세요.',
      } as const)
    : result;

  return (
    <Screen
      title="프로필 수정"
      lead="바꾼 정보는 등록된 센터에도 보여요."
      topKey={notice?.title}
      notice={notice && <Notice key={notice.title} {...notice} />}
      bar={<BackBar onPress={locked ? undefined : () => router.back()} />}
      footer={
        <Button
          large
          label="저장"
          busy={saving !== undefined}
          disabled={offline}
          disabledReason={disabledReason}
          onPress={save}
        />
      }
    >
      <PersonalFields
        info={info}
        onChange={(change) => {
          setInfo((now) => ({ ...now, ...change }));
          setResult(null);
        }}
        errors={errors}
        tooYoung={PROFILE_TOO_YOUNG}
        disabled={saving !== undefined}
      />
    </Screen>
  );
}
