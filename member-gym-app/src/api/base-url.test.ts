import assert from 'node:assert/strict';
import test from 'node:test';

import { parseBaseUrl as parse } from './base-url.ts';

const parseBaseUrl = (value: string | undefined) => parse(value, 'EXPO_PUBLIC_API_BASE_URL', 8080);

test('http와 https 주소를 받고 끝의 /를 뗀다', () => {
  assert.equal(parseBaseUrl('http://10.0.2.2:8080'), 'http://10.0.2.2:8080');
  assert.equal(parseBaseUrl('https://api.example.com/'), 'https://api.example.com');
});

test('값이 없으면 변수 이름을 알려 준다', () => {
  assert.throws(() => parseBaseUrl(undefined), /EXPO_PUBLIC_API_BASE_URL이 없어요/);
  assert.throws(() => parseBaseUrl(''), /EXPO_PUBLIC_API_BASE_URL이 없어요/);
});

test('주소 모양이 아니면 받은 값을 알려 준다', () => {
  for (const value of [
    '10.0.2.2:8080',
    'ftp://example.com',
    'http://',
    'http://a b',
    'http://10.0.2.2:port',
    'http://10.0.2.2:8080/api/v1',
  ]) {
    assert.throws(() => parseBaseUrl(value), /모양이 잘못됐어요/, value);
  }
});
