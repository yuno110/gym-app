import type { ErrorInfo } from 'react'

/**
 * 화면을 그리다 난 오류를 콘솔에 남긴다. 어디로도 보내지 않는다. main.tsx가 React에 준다.
 * 오류의 글에는 회원의 이름이나 서버의 응답이 들어 있을 수 있어, 종류와 멈춘 부품의 자리만 남긴다. 개발 서버에서만 원래 오류를 함께 남긴다.
 */
export function logCrash(error: unknown, { componentStack }: Pick<ErrorInfo, 'componentStack'>) {
  console.error('화면을 그리다 오류가 났어요', error instanceof Error ? error.name : typeof error, componentStack)
  if (import.meta.env.DEV) console.error(error)
}
