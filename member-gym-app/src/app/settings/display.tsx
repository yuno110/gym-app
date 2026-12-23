import { useRouter } from 'expo-router';

import { ChoiceList } from '../../components/choice-list';
import { BackBar, Screen, SectionTitle } from '../../components/screen';
import { getColors, type ColorTheme } from '../../theme/colors';
import { BRIGHTNESSES, COLOR_THEMES, type Brightness } from '../../theme/preference';
import { useTheme } from '../../theme/theme-provider';

const brightnessNames: Record<Brightness, string> = {
  system: '시스템 설정 따름',
  light: '라이트',
  dark: '다크',
};
const colorNames: Record<ColorTheme, string> = { teal: '청록', denim: '데님', pink: '핑크' };

/** 밝기와 색상 고르기. 고르면 바로 앱 전체가 바뀌고 이 폰에 저장된다. */
export default function DisplayScreen() {
  const router = useRouter();
  const { isDark, brightness, setBrightness, colorTheme, setColorTheme } = useTheme();
  return (
    <Screen
      title="화면"
      lead="고른 테마는 이 폰에만 저장돼요."
      bar={<BackBar onPress={() => router.back()} />}
    >
      <SectionTitle>밝기</SectionTitle>
      <ChoiceList
        label="화면 테마"
        options={BRIGHTNESSES.map((value) => ({ value, label: brightnessNames[value] }))}
        value={brightness}
        onChange={setBrightness}
      />
      <SectionTitle>색상</SectionTitle>
      <ChoiceList
        label="색상"
        options={COLOR_THEMES.map((value) => ({
          value,
          label: colorNames[value],
          swatch: getColors(value, isDark ? 'dark' : 'light').accent,
        }))}
        value={colorTheme}
        onChange={setColorTheme}
      />
    </Screen>
  );
}
