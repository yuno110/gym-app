import type { Page } from '@playwright/test'

/**
 * 화면의 메모리(힙) 어딘가에 이 글자가 남아 있는지. 화면, 저장소, 캐시에서 보이지 않아도 앞서 그린 화면의 함수가 붙들고 있으면 있다.
 * 다 쓴 것을 먼저 치우고 찍는다. 한 번에 2~4초 걸리므로 남으면 안 되는 비밀값을 볼 때만 쓴다.
 */
export async function inHeap(page: Page, text: string): Promise<boolean> {
  const cdp = await page.context().newCDPSession(page)
  const parts: string[] = []
  cdp.on('HeapProfiler.addHeapSnapshotChunk', ({ chunk }) => parts.push(chunk))
  await cdp.send('HeapProfiler.enable')
  for (let turn = 0; turn < 3; turn += 1) await cdp.send('HeapProfiler.collectGarbage')
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false })
  await cdp.detach()
  const { strings } = JSON.parse(parts.join('')) as { strings: string[] }
  return strings.some((it) => it.includes(text))
}
