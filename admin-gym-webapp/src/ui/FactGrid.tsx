import type { ComponentProps } from 'react'
import { Link } from 'react-router'
import { cn } from '@/lib/utils'
import { Chip } from './Chip'

export type Fact = {
  name: string
  lines: string[]
  /** 첫 줄 뒤에 붙는 상태 표시 */
  chip?: { tone: ComponentProps<typeof Chip>['tone']; label: string }
  /** 값을 누르면 갈 화면 */
  to?: string
  /** 값 아래에 흐리게 붙는 설명 */
  help?: string
}

/** 이름과 값을 두 열로 맞춘 목록. 확인창과 신청자 정보처럼 값을 하나씩 읽어 견줄 때 쓴다. 공백이 이어져도 그대로 보인다. */
export function FactGrid({ facts, fit }: { facts: Fact[]; /** 긴 이름이 있어 600px부터 이름 열을 그 길이에 맞춘다. */ fit?: boolean }) {
  return (
    <dl
      className={cn(
        'grid gap-x-gym-12 gap-y-gym-10 sm:gap-x-gym-16 sm:gap-y-gym-12',
        fit
          ? 'grid-cols-[88px_minmax(0,1fr)] sm:grid-cols-[minmax(88px,max-content)_minmax(0,1fr)]'
          : 'grid-cols-[72px_minmax(0,1fr)] sm:grid-cols-[88px_minmax(0,1fr)]',
      )}
    >
      {facts.map(({ name, lines, chip, to, help }) => (
        <div key={name} className="contents">
          <dt className="text-gym-muted">{name}</dt>
          <dd className="font-semibold">
            {lines.map((line, index) => (
              <span key={index} className="block whitespace-pre-wrap">
                {to ? (
                  <Link to={to} className="text-gym-accent-text underline underline-offset-4">
                    {line}
                  </Link>
                ) : (
                  line
                )}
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
