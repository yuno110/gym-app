import { permissionNames, PERMISSION_RULES } from '@/access/permission-rules'
import type { Permission } from '@/access/permissions'
import { dateOf, timeOf } from '@/lib/datetime'
import type { Fact } from '@/ui/FactGrid'
import { UNKNOWN } from './operations'

// 앱 관리자가 사유를 적은 일의 바꾸기 전과 뒤(AW-60). 값의 모양은 행위마다 다르다(07 12.3절).
// 서버의 키와 값을 그대로 보이지 않는다. 모르는 값이면 확인할 수 없다고 하고, 모르는 키면 더 있다고만 알린다.

type Values = Record<string, unknown>
type Shown = { name: string; text: (value: unknown) => string | undefined }

const oneOf =
  (words: Record<string, string>) =>
  (value: unknown): string | undefined =>
    Object.hasOwn(words, String(value)) ? words[String(value)] : undefined

const counted =
  (unit: string, none?: string) =>
  (value: unknown): string | undefined =>
    value === null ? none : typeof value === 'number' ? `${value.toLocaleString('ko-KR')}${unit}` : undefined

const isInstant = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))

function permissions(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined
  const known = permissionNames(value as Permission[])
  const isKnown = (id: unknown) => PERMISSION_RULES.some((rule) => rule.id === id)
  return [...known, ...(value.every(isKnown) ? [] : [UNKNOWN])].join(', ') || '없음'
}

/** 화면에 보이는 순서다. */
const SHOWN: Record<string, Shown> = {
  centerStatus: { name: '상태', text: oneOf({ active: '운영 중', suspended: '정지' }) },
  active: { name: '상태', text: oneOf({ true: '활성', false: '비활성' }) },
  status: {
    name: '상태',
    text: oneOf({ active: '등록됨', disconnected: '연결 끊김', confirmed: '예약', cancelled: '취소됨' }),
  },
  cancelledAt: {
    name: '상태',
    text: (value) => (value === null ? '개설됨' : isInstant(value) ? '폐강' : undefined),
  },
  revokedAt: {
    name: '회수 시각',
    text: (value) => (value === null ? '없음' : isInstant(value) ? `${dateOf(value)} ${timeOf(value)}` : undefined),
  },
  endsOn: {
    name: '종료일',
    text: (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined),
  },
  totalUses: { name: '총 횟수', text: counted('회') },
  remainingUses: { name: '남은 횟수', text: counted('회', '무제한') },
  confirmedCount: { name: '확정 예약', text: counted('명') },
  waitingCount: { name: '대기', text: counted('명') },
  attendance: { name: '출석', text: oneOf({ present: '출석', absent: '결석' }) },
  passwordChangeRequired: { name: '다음 로그인 때 비밀번호 변경', text: oneOf({ true: '필요', false: '필요 없음' }) },
  permissions: { name: '권한', text: permissions },
}

/** 서버가 견주는 데만 쓰는 번호. 사람에게 뜻이 없어 보이지 않는다. */
const INNER = ['version', 'statusVersion']

const valuesOf = (value: unknown): Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Values) : {}

export function changesOf({ operation, before, after }: { operation: string; before?: unknown; after?: unknown }): Fact[] {
  const [old, now] = [valuesOf(before), valuesOf(after)]
  const keys = Object.keys({ ...old, ...now })
  const facts = Object.entries(SHOWN).flatMap(([key, { name, text }]): Fact[] => {
    if (!keys.includes(key)) return []
    // 기간제로 한 예약은 돌려줄 횟수가 없다.
    if (operation === 'admin_cancel_booking' && key === 'remainingUses' && old[key] === null && now[key] === null) return []
    const line = (values: Values) => text(values[key]) ?? UNKNOWN
    return [{ name, lines: [`바꾸기 전: ${line(old)}`, `바꾼 뒤: ${line(now)}`] }]
  })
  const hasMore = keys.some((key) => !Object.hasOwn(SHOWN, key) && !INNER.includes(key))
  return hasMore ? [...facts, { name: '그 밖의 값', lines: ['여기에 보이지 못한 값이 더 있어요.'] }] : facts
}
