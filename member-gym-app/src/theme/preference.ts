import type { ColorTheme } from './colors';

/** 밝기 설정. system은 휴대폰 설정을 따른다. */
export type Brightness = 'system' | 'light' | 'dark';

export const BRIGHTNESSES: Brightness[] = ['system', 'light', 'dark'];
export const COLOR_THEMES: ColorTheme[] = ['teal', 'denim', 'pink'];

/** 저장된 값을 읽는다. 값이 없거나 모르는 값이면 기본값이다. */
export function parseBrightness(value: string | null): Brightness {
  return BRIGHTNESSES.find((item) => item === value) ?? 'system';
}

export function parseColorTheme(value: string | null): ColorTheme {
  return COLOR_THEMES.find((item) => item === value) ?? 'teal';
}
