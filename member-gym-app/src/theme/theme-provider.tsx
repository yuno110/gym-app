import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { SplashScreen } from 'expo-router';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { getColors, type Colors, type ColorTheme } from './colors';
import { fontFiles } from './fonts';
import { parseBrightness, parseColorTheme, type Brightness } from './preference';

const BRIGHTNESS_KEY = 'theme.brightness';
const COLOR_KEY = 'theme.color';

type Theme = {
  colors: Colors;
  isDark: boolean;
  fontsLoaded: boolean;
  /** 고른 설정. 고르면 바로 바뀌고 이 폰에만 저장한다. */
  brightness: Brightness;
  colorTheme: ColorTheme;
  setBrightness: (value: Brightness) => void;
  setColorTheme: (value: ColorTheme) => void;
};

const ThemeContext = createContext<Theme | null>(null);

// 저장된 테마와 글꼴을 읽을 때까지 시작 화면을 그대로 둔다. 다른 색이 먼저 보이지 않게 한다.
SplashScreen.preventAutoHideAsync();

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [saved, setSaved] = useState<{ brightness: Brightness; colorTheme: ColorTheme }>();
  const [fontsLoaded, fontError] = useFonts(fontFiles);

  useEffect(() => {
    readSaved().then(setSaved);
  }, []);

  const brightness = saved?.brightness ?? 'system';
  const colorTheme = saved?.colorTheme ?? 'teal';
  const isDark = (brightness === 'system' ? systemScheme : brightness) === 'dark';
  const colors = getColors(colorTheme, isDark ? 'dark' : 'light');
  const ready = saved !== undefined && (fontsLoaded || fontError !== null);

  useEffect(() => {
    if (!ready) return;
    // 화면 뒤의 바탕(키보드가 오르내릴 때 등에 보인다)도 테마 색으로 맞춘다.
    SystemUI.setBackgroundColorAsync(colors.bg);
    SplashScreen.hide();
  }, [ready, colors.bg]);

  if (!ready) return null;

  const theme: Theme = {
    colors,
    isDark,
    fontsLoaded,
    brightness,
    colorTheme,
    setBrightness: (value) => {
      setSaved({ brightness: value, colorTheme });
      save(BRIGHTNESS_KEY, value);
    },
    setColorTheme: (value) => {
      setSaved({ brightness, colorTheme: value });
      save(COLOR_KEY, value);
    },
  };

  return (
    <ThemeContext.Provider value={theme}>
      {children}
      <StatusBar style={isDark ? 'light' : 'dark'} />
    </ThemeContext.Provider>
  );
}

/** 지금 테마의 색과 설정. 색은 useTheme().colors.역할이름으로 쓴다. */
export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme은 ThemeProvider 안에서만 쓸 수 있어요.');
  return theme;
}

async function readSaved() {
  try {
    return {
      brightness: parseBrightness(await AsyncStorage.getItem(BRIGHTNESS_KEY)),
      colorTheme: parseColorTheme(await AsyncStorage.getItem(COLOR_KEY)),
    };
  } catch {
    console.warn('저장된 테마를 읽지 못해 기본값으로 시작해요.');
    return { brightness: parseBrightness(null), colorTheme: parseColorTheme(null) };
  }
}

function save(key: string, value: string) {
  AsyncStorage.setItem(key, value).catch(() => console.warn('테마를 저장하지 못했어요.'));
}
