import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { getColors, type ColorTheme, type Scheme } from './colors.ts';
import { COLOR_THEMES, parseBrightness, parseColorTheme } from './preference.ts';
import { radius, size, space } from './sizes.ts';
import { MAX_FONT_SCALE, typography } from './typography.ts';

// 디자인 문서의 값 파일. 앱의 값은 이 파일과 같아야 한다.
const cssUrl = new URL('../../../docs/member-app/flows/tokens-b.css', import.meta.url);
const css = readFileSync(cssUrl, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** 선택자 하나의 --이름: 값을 읽는다. */
function readBlock(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `${selector} 구간이 없다`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
  );
}

const COLOR_VALUE = /^(#[0-9A-F]{6}|rgba\(.+\))$/i;
const toKebab = (role: string) => role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const pickColors = (block: Record<string, string>) =>
  Object.fromEntries(Object.entries(block).filter(([, value]) => COLOR_VALUE.test(value)));

/** 브라우저가 겹쳐 적용하는 순서대로 합친, 시안의 실제 색 */
function designColors(color: ColorTheme, scheme: Scheme): Record<string, string> {
  const named = color === 'teal' ? '' : `[data-color="${color}"]`;
  const selectors = ['html'];
  if (scheme === 'dark') selectors.push('html[data-eff-theme="dark"]');
  if (named) selectors.push(`html${named}`);
  if (named && scheme === 'dark') selectors.push(`html${named}[data-eff-theme="dark"]`);
  return Object.assign({}, ...selectors.map((selector) => pickColors(readBlock(selector))));
}

for (const color of COLOR_THEMES) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${color} ${scheme}: 역할 29개가 빠짐없이 있고 tokens-b.css와 같다`, () => {
      const app = Object.fromEntries(
        Object.entries(getColors(color, scheme)).map(([role, value]) => [toKebab(role), value]),
      );
      assert.equal(Object.keys(app).length, 29);
      assert.deepEqual(app, designColors(color, scheme));
    });
  }
}

test('글자 크기와 줄 높이가 tokens-b.css와 같다', () => {
  const root = readBlock('html');
  for (const [name, { fontSize, lineHeight }] of Object.entries(typography)) {
    const token = name.replace(/(\d+)$/, '-$1');
    assert.equal(`${fontSize}px`, root[token], name);
    assert.equal(`${lineHeight}px`, root[`${token}-lh`], name);
  }
});

test('간격·모서리·크기가 tokens-b.css와 같다', () => {
  const root = readBlock('html');
  for (const [name, value] of Object.entries(space)) {
    assert.equal(`${value}px`, root[`space-${name.slice(1)}`], name);
  }
  for (const [name, value] of Object.entries(radius)) {
    assert.equal(`${value}px`, root[`radius-${name.replace(/^r/, '')}`], name);
  }
  for (const [name, value] of Object.entries(size)) {
    assert.equal(`${value}px`, root[toKebab(name)], name);
  }
});

test('글자 크기는 120%까지만 따른다', () => {
  assert.equal(MAX_FONT_SCALE, 1.2);
});

test('저장된 테마를 읽고, 없거나 모르는 값이면 기본값이다', () => {
  for (const value of ['system', 'light', 'dark']) assert.equal(parseBrightness(value), value);
  for (const value of ['teal', 'denim', 'pink']) assert.equal(parseColorTheme(value), value);
  for (const value of [null, '', 'orange', 'Dark', 'toString']) {
    assert.equal(parseBrightness(value), 'system');
    assert.equal(parseColorTheme(value), 'teal');
  }
});
