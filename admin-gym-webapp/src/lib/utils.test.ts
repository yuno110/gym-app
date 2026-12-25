import { expect, test } from 'vitest'
import { cn } from './utils'

test('토큰의 글자 크기와 색, 경계의 굵기와 색을 서로 지우지 않는다', () => {
  expect(cn('text-gym-body-15', 'text-gym-muted')).toBe('text-gym-body-15 text-gym-muted')
  expect(cn('text-gym-figure-40', 'text-gym-muted')).toBe('text-gym-figure-40 text-gym-muted')
  expect(cn('border-gym-control', 'border-gym-accent')).toBe('border-gym-control border-gym-accent')
})

test('부품의 기본 모양은 뒤에 적은 토큰이 대신한다', () => {
  expect(cn('border border-input', 'border-gym-control border-gym-disabled')).toBe('border-gym-control border-gym-disabled')
  expect(cn('rounded-lg text-sm', 'rounded-gym-full text-gym-body-15')).toBe('rounded-gym-full text-gym-body-15')
})
