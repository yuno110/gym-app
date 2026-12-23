import { CONTENT_HREF, focusContent } from './content'

/** 키보드로 메뉴를 지나 본문으로 바로 간다. 초점을 받을 때만 보인다. */
export function SkipLink() {
  return (
    <a
      href={CONTENT_HREF}
      onClick={(event) => {
        // 주소에 #content를 남기지 않는다.
        event.preventDefault()
        focusContent()
      }}
      className="absolute -top-15 left-gym-8 z-60 rounded-gym-16 bg-gym-surface px-gym-16 py-gym-12 underline focus:top-gym-8"
    >
      본문으로 건너뛰기
    </a>
  )
}
