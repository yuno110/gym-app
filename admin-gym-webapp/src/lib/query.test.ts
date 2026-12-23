import { expect, test } from 'vitest'
import { queryClient, queryKeys } from './query'

test('조회는 저절로 다시 시도하거나 다시 읽지 않는다', () => {
  expect(queryClient.getDefaultOptions().queries).toEqual({
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 0,
    gcTime: 300_000,
    networkMode: 'always',
  })
})

test('센터 키는 앞자리로 한꺼번에 지울 수 있다', () => {
  const old = queryKeys.center(1, 1, 'c1', 'staffCenters', 'a')
  const now = queryKeys.center(1, 2, 'c1', 'staffCenters', 'a')
  queryClient.setQueryData(old, 'old')
  queryClient.setQueryData(now, 'now')
  queryClient.removeQueries({ queryKey: old.slice(0, 3) })
  expect(queryClient.getQueryData(old)).toBeUndefined()
  expect(queryClient.getQueryData(now)).toBe('now')
  queryClient.clear()
})
