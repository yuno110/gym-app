/** 확인창, 안내, 버튼에 들어가는 말. 동작의 이름만 다르고 나머지는 모든 화면이 같다. */
export type CommandWords = {
  /** 실행 버튼 */
  run: string
  /** 처리 중인 실행 버튼 */
  running: string
  /** 효과가 없을 때 */
  notDone: string
  /** 결과를 모를 때 */
  unknown: string
  doNotRepeat: string
}

/**
 * "등록", "저장"처럼 "하다"가 붙는 동작의 말. "만들기"처럼 다르게 바뀌는 것은 달라지는 말을 함께 준다.
 *
 *   commandWords('승인', { run: '이어서 승인' })
 */
export const commandWords = (action: string, others: Partial<CommandWords> = {}): CommandWords => ({
  run: action,
  running: `${action}하는 중`,
  notDone: `${action}하지 않았어요.`,
  unknown: `${action}됐는지 확인하지 못했어요`,
  doNotRepeat: `다시 ${action}하지 마세요.`,
  ...others,
})
