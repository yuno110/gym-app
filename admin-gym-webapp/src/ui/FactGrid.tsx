import type { ComponentProps } from 'react'
import { Chip } from './Chip'

export type Fact = {
  name: string
  lines: string[]
  /** 첫 줄 뒤에 붙는 상태 표시 */
  chip?: { tone: ComponentProps<typeof Chip>['tone']; label: string }
  /** 값 아래에 흐리게 붙는 설명 */
  help?: string
}

/** 이름과 값을 두 열로 맞춘 목록. 확인창과 신청자 정보처럼 값을 하나씩 읽어 견줄 때 쓴다. 공백이 이어져도 그대로 보인다. */
export function FactGrid({ facts }: { facts: Fact[] }) {
  return (
    <dl className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-gym-12 gap-y-gym-10 sm:grid-cols-[88px_minmax(0,1fr)] sm:gap-x-gym-16 sm:gap-y-gym-12">
      {facts.map(({ name, lines, chip, help }) => (
        <div key={name} className="contents">
          <dt className="text-gym-muted">{name}</dt>
          <dd className="font-semibold">
            {lines.map((line, index) => (
              <span key={index} className="block whitespace-pre-wrap">
                {line}
                {index === 0 && chip && (
                  <>
                    {' '}
                    <Chip tone={chip.tone}>{chip.label}</Chip>
                  </>
                )}
              </span>
            ))}
            {help && <span className="block text-gym-label-14 font-normal text-gym-muted">{help}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}
