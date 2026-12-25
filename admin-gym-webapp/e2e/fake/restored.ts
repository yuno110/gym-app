import type { Page } from '@playwright/test'

// 다른 사이트로 갔다 뒤로 와 브라우저가 화면을 되살린 때(bfcache)를 흉내 낸다. Playwright는 Chrome의 bfcache를 끄고 띄우고,
// 개발 서버의 화면은 연결을 열어 두어 멈춰 둘 수 없다. 그래서 그때 오는 두 알림만 차례로 보낸다.

const send = (page: Page, type: 'pagehide' | 'pageshow') =>
  page.evaluate((type) => {
    dispatchEvent(new PageTransitionEvent(type, { persisted: true }))
    // 숨긴 글은 들어 있지 않다.
    return document.body.innerText
  }, type)

/** 떠난다. 떠난 바로 그때 화면에 보이는 글을 준다. 되살아난 첫 모습이다. */
export const leaveSite = (page: Page) => send(page, 'pagehide')
/** 뒤로 와 되살아난다. */
export const comeBack = (page: Page) => send(page, 'pageshow')
