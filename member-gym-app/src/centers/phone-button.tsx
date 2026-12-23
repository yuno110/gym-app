import { Linking } from 'react-native';

import { TextButton } from '../components/text-button';

/** 센터 번호를 채운 전화 앱을 연다. */
export function PhoneButton({ phone }: { phone: string }) {
  const call = () => {
    Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() =>
      console.warn('전화 앱을 열지 못했어요.'),
    );
  };
  return <TextButton label="전화 걸기" onPress={call} />;
}
