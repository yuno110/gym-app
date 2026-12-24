import { useQuery } from '@tanstack/react-query';
import { Redirect } from 'expo-router';

import { PhoneChangeFlow } from '../../account/phone-change-flow';
import { useCenters } from '../../centers/centers-provider';
import { memberQueries } from '../../queries/app-queries';

/** 번호 변경. 휴대폰 번호 상세에서 연다. */
export default function PhoneChangeScreen() {
  const { owner } = useCenters();
  const { data: profile } = useQuery(memberQueries.profile(owner));
  return profile ? (
    <PhoneChangeFlow owner={owner} phone={profile.phone} />
  ) : (
    <Redirect href="/settings/account" />
  );
}
