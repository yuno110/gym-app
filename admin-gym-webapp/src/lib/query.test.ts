import { notifyManager, QueryObserver } from '@tanstack/react-query'
import { afterEach, describe, expect, test } from 'vitest'
import { queryClient, queryKeys, rereadQueries } from './query'

afterEach(() => queryClient.clear())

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
})

describe('변경이 끝난 뒤 다시 읽기', () => {
  const key = queryKeys.center(1, 1, 'c1', 'classTypes')

  let marks = 0
  /**
   * 지금까지 온 답이 화면에 다 닿을 때까지 기다린다. 표지로 새 조회를 열어, 읽는 중으로 보이면 답하고 그 답이 보이면 끝낸다.
   * 알림은 생긴 차례대로 닿으므로 그때는 앞의 것이 모두 닿았다. 시간을 정하지 않아 PC가 바빠도 같고, 버린 답이 아무 일도 하지 않은 것도 본다.
   */
  const settled = () =>
    new Promise<void>((resolve) => {
      let answer = () => {}
      const mark = new QueryObserver(queryClient, {
        queryKey: ['표지', (marks += 1)],
        queryFn: () => new Promise<string>((done) => (answer = () => done('닿음'))),
      })
      const leave = mark.subscribe(
        notifyManager.batchCalls(() => {
          if (!mark.getCurrentResult().isSuccess) return answer()
          leave()
          resolve()
        }),
      )
    })

  /** 이 조회를 보는 화면. 물을 때마다 답을 붙들고, 화면에 나온 상태를 차례로 적는다. */
  function watch({ seed, queryKey = key }: { seed?: string; queryKey?: readonly unknown[] } = {}) {
    if (seed) queryClient.setQueryData(queryKey, seed)
    const asked: { answer: (text: string) => void; fail: () => void }[] = []
    const observer = new QueryObserver<string>(queryClient, {
      queryKey,
      queryFn: () => new Promise((answer, reject) => asked.push({ answer, fail: () => reject(new Error('끊김')) })),
    })
    const seen: string[] = []
    // useQuery처럼 알림을 모아 받고, 받은 때의 지금 값을 읽는다.
    const leave = observer.subscribe(
      notifyManager.batchCalls(() => {
        const { data, isFetching, isError } = observer.getCurrentResult()
        seen.push(`${isFetching ? '읽는 중' : '멈춤'} ${isError ? '실패' : (data ?? '없음')}`)
      }),
    )
    return { observer, asked, seen, leave, state: () => queryClient.getQueryState(queryKey) }
  }

  test('처음 읽는 중이면 새로 읽고, 앞의 답은 언제 와도 버린다. 화면은 줄곧 읽는 중이다', async () => {
    const { asked, seen, state } = watch()
    await settled()
    rereadQueries('c1', ['classTypes'])
    await settled()
    expect(asked).toHaveLength(2)
    asked[0]!.answer('앞것')
    await settled()
    expect(state()).toMatchObject({ data: undefined, status: 'pending', fetchStatus: 'fetching' })
    asked[1]!.answer('새것')
    await settled()
    expect(state()).toMatchObject({ data: '새것', status: 'success', fetchStatus: 'idle', isInvalidated: false })
    expect(new Set(seen.slice(0, -1))).toEqual(new Set(['읽는 중 없음']))
    expect(seen.at(-1)).toBe('멈춤 새것')
  })

  test('버린 앞의 요청이 실패해도 알리지 않고, 새로 읽은 것이 실패하면 실패다', async () => {
    const { asked, seen, state } = watch()
    rereadQueries('c1', ['classTypes'])
    asked[0]!.fail()
    await settled()
    expect(state()).toMatchObject({ status: 'pending', fetchStatus: 'fetching', errorUpdateCount: 0 })
    asked[1]!.fail()
    await settled()
    expect(seen.at(-1)).toBe('멈춤 실패')
  })

  test('실패한 뒤 다시 시도하는 중에도 새로 읽고, 앞의 실패를 다시 보이지 않는다', async () => {
    const { observer, asked, seen, state } = watch()
    asked[0]!.fail()
    await settled()
    void observer.refetch({ cancelRefetch: false })
    await settled()
    seen.length = 0
    rereadQueries('c1', ['classTypes'])
    await settled()
    expect(new Set(seen)).not.toContain('멈춤 실패')
    asked[1]!.answer('앞것')
    asked[2]!.answer('새것')
    await settled()
    expect(state()).toMatchObject({ data: '새것', status: 'success' })
  })

  test('잇달아 부르면 마지막에 읽은 것만 남는다', async () => {
    const { asked, state } = watch()
    rereadQueries('c1', ['classTypes'])
    rereadQueries('c1', ['classTypes'])
    await settled()
    expect(asked).toHaveLength(3)
    asked[2]!.answer('마지막')
    asked[1]!.answer('가운데')
    asked[0]!.answer('처음')
    await settled()
    expect(state()).toMatchObject({ data: '마지막', fetchStatus: 'idle' })
  })

  test.each([['classes', true], ['classRoster', true], ['member', false], ['pendingCount', false]] as const)(
    '%s를 다시 읽을 때 대시보드의 오늘 현황도 읽는지는 %s다',
    async (name, rereads) => {
      const { asked } = watch({ seed: '앞것', queryKey: queryKeys.center(1, 1, 'c1', 'todaySummary') })
      const before = asked.length
      rereadQueries('c2', [name])
      await settled()
      expect(asked).toHaveLength(before)
      rereadQueries('c1', [name])
      await settled()
      expect(asked).toHaveLength(before + (rereads ? 1 : 0))
    },
  )

  test('가던 답을 기다리던 쪽은 실패하지 않고 새로 읽은 것을 받는다', async () => {
    const { observer, asked } = watch()
    const waiters = [
      observer.refetch({ cancelRefetch: false }).then(({ data }) => data),
      queryClient.fetchQuery({ queryKey: key, queryFn: () => '묻지 않는다' }),
    ]
    rereadQueries('c1', ['classTypes'])
    asked[0]!.answer('앞것')
    await settled()
    asked[1]!.answer('새것')
    expect(await Promise.all(waiters)).toEqual(['새것', '새것'])
  })

  test('처음 읽는 중에 화면을 떠났으면 새로 묻지 않고 앞의 답도 남기지 않는다. 다시 열면 읽는다', async () => {
    const left = watch()
    left.leave()
    rereadQueries('c1', ['classTypes'])
    left.asked[0]!.answer('앞것')
    await settled()
    expect(left.asked).toHaveLength(1)
    expect(left.state()).toMatchObject({ data: undefined, fetchStatus: 'idle' })
    const back = watch()
    expect(back.asked).toHaveLength(1)
    back.asked[0]!.answer('새것')
    await settled()
    expect(back.state()).toMatchObject({ data: '새것' })
  })

  test('자료가 있으면 그대로 보인 채 새로 읽고, 앞의 답은 버린다', async () => {
    const { asked, seen, state } = watch({ seed: '읽어 둔 것' })
    rereadQueries('c1', ['classTypes'])
    await settled()
    expect(asked).toHaveLength(2)
    asked[1]!.answer('새것')
    asked[0]!.answer('앞것')
    await settled()
    expect(state()).toMatchObject({ data: '새것', isInvalidated: false })
    expect(new Set(seen.slice(0, -1))).toEqual(new Set(['읽는 중 읽어 둔 것']))
  })

  test.each([
    ['다른 이름', queryKeys.center(1, 1, 'c1', 'members')],
    ['다른 센터', queryKeys.center(1, 1, 'c2', 'classTypes')],
  ])('%s의 처음 읽기는 건드리지 않는다', async (_, queryKey) => {
    const { asked, state } = watch({ queryKey })
    rereadQueries('c1', ['classTypes'])
    asked[0]!.answer('그대로')
    await settled()
    expect(asked).toHaveLength(1)
    expect(state()).toMatchObject({ data: '그대로' })
  })
})
