import type { Page } from '@playwright/test'
import type * as Stops from './use-stops'

// 화면을 그리다 오류가 난 때를 만든다. 제품 코드에는 멈추는 길이 없고, 개발 서버가 준 파일에 시험이 한 줄을 끼운다.

/** 이 부품을 stop으로 멈출 수 있게 한다. 화면을 열기 전에 부른다. file은 src 아래의 경로다. */
export const canStop = (page: Page, file: string, name: string) =>
  page.route(`**/src/${file}*`, async (route) => {
    const response = await route.fetch()
    const code = await response.text()
    const head = new RegExp(`function ${name}\\([^]*?\\) \\{\\n`)
    if (!head.test(code)) throw new Error(`${file}에서 ${name}을 찾지 못했다`)
    const body = code.replace(head, (found) => `${found}useStops(${JSON.stringify(name)});\n`)
    await route.fulfill({ response, body: `import { useStops } from '/e2e/fake/use-stops.ts';\n${body}` })
  })

/** 이 부품들을 바로 멈춘다. 이름을 주지 않으면 고쳐진 것이다. */
export const stop = (page: Page, ...names: string[]) =>
  page.evaluate(
    async ([path, names]) => ((await import(path)) as typeof Stops).useStopped.setState({ names }),
    ['/e2e/fake/use-stops.ts', names] as const,
  )

/** 변경이 끝나고 누른 화면이 아직 넘어가지 않은 순간에 멈춘다. 보내기 전에 부른다. */
export const stopWhenFinished = (page: Page, name: string) =>
  page.evaluate(
    async ([path, store, name]) => {
      const { useStopped } = (await import(path)) as typeof Stops
      const { useCommands } = (await import(store)) as typeof import('../../src/command/command-store')
      useCommands.subscribe(({ finished }) => {
        if (finished.length > 0) useStopped.setState({ names: [name] })
      })
    },
    ['/e2e/fake/use-stops.ts', '/src/command/command-store.ts', name] as const,
  )
