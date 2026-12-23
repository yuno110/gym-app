import { Search } from 'lucide-react'
import type { Ref } from 'react'

type Props = {
  /** 읽어 주는 이름 */
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  ref?: Ref<HTMLInputElement>
}

/** 목록 위의 검색 칸. 거르는 일은 화면이 한다. 검색어를 주소나 저장소에 넣지 않는다. */
export function SearchField({ label, placeholder, value, onChange, ref }: Props) {
  return (
    // 초점 윤곽선은 안쪽 입력칸 대신 바깥 테두리에 그린다.
    <label className="flex min-h-gym-touch-min min-w-0 items-center gap-gym-8 rounded-gym-16 border-gym-control border-gym-disabled bg-gym-surface px-3.5 text-gym-muted focus-within:outline-(length:--gym-focus-width) focus-within:outline-offset-(--gym-focus-offset) focus-within:outline-gym-focus">
      <Search aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20 shrink-0" />
      <span className="sr-only">{label}</span>
      <input
        ref={ref}
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="-my-gym-2 min-h-gym-touch-min w-full min-w-0 flex-1 bg-transparent pt-gym-2 text-gym-text outline-none! placeholder:text-gym-muted placeholder:opacity-100 [&::-webkit-search-cancel-button]:hidden"
      />
    </label>
  )
}
