type Kind = 'localStorage' | 'sessionStorage'

// 저장소가 가득 차면 쓸 때, 브라우저가 쿠키와 사이트 데이터를 막았으면 저장소를 부르기만 해도 예외가 난다.
// 여기에는 없어도 앱이 도는 값만 두므로 예외를 삼킨다. 앱의 코드는 저장소를 직접 부르지 않고 이 함수들을 쓴다.

/** 읽을 수 없으면 없는 것과 같다. */
export function readStored(kind: Kind, key: string): string | null {
  try {
    return globalThis[kind].getItem(key)
  } catch {
    return null
  }
}

/** 쓰지 못하면 앞의 값도 지운다. 옛 값이 지금 값처럼 읽히지 않는다. */
export function writeStored(kind: Kind, key: string, value: string) {
  try {
    globalThis[kind].setItem(key, value)
  } catch {
    removeStored(kind, key)
  }
}

export function removeStored(kind: Kind, key: string) {
  try {
    globalThis[kind].removeItem(key)
  } catch {
    // 막힌 저장소에는 지울 것도 없다.
  }
}
