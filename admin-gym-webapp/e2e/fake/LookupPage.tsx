import { RotateCw, UserRound } from 'lucide-react'
import { useId, useState } from 'react'
import { useParams } from 'react-router'
import { listClassTypes } from '../../../contracts/generated/admin/sdk.gen.js'
import { useCenterQuery } from '../../src/api/queries'
import { DetailBack } from '../../src/frame/DetailBack'
import { phoneLabel } from '../../src/lib/phone'
import { Chip } from '../../src/ui/Chip'
import { ExpandButton } from '../../src/ui/ExpandButton'
import { IconButton } from '../../src/ui/IconButton'
import { ListHead } from '../../src/ui/ListHead'
import { ListRow, RowLink } from '../../src/ui/ListRow'
import { Paged } from '../../src/ui/Paged'
import { Panel } from '../../src/ui/Panel'
import { SearchField } from '../../src/ui/SearchField'
import { SplitView } from '../../src/ui/SplitView'
import { StateBlock } from '../../src/ui/StateBlock'
import { useListSearch } from '../../src/ui/use-list-search'
import { useScreenTitle } from '../../src/ui/use-screen-title'

declare global {
  interface Window {
    /** 목록에 둘 사람의 수 */
    lookupCount?: number
  }
}

/** p3부터는 하단 탭을 숨기는 상세다. */
const HIDES_TABS = 3

/**
 * 목록과 상세가 있는 조회 화면의 흉내. 화면 틀과 함께 쓰는 부품을 폭마다 본다.
 * 아직 만들지 않은 공지의 두 주소에 끼운다. 이름과 번호는 지어낸 것이다.
 */
export function NotOpenPage({ name }: { name: string }) {
  return name === '공지' ? <LookupPage /> : <h1>{name}</h1>
}

const people = Array.from({ length: window.lookupCount ?? 60 }, (_, index) => ({
  id: `p${index + 1}`,
  name: `김가상 ${index + 1}`,
  phone: `8210${String(index + 1).padStart(8, '0')}`,
}))

function LookupPage() {
  const titleRef = useScreenTitle()
  const titleId = useId()
  const { centerId, announcementId: id } = useParams()
  const { found, search } = useListSearch(people, ({ name }) => name)
  const base = `/centers/${centerId}/notices`
  const person = people.find((it) => it.id === id)
  return (
    <SplitView
      titleId={titleId}
      detailLabel="사람 상세"
      detailOpen={id !== undefined}
      list={
        <>
          <ListHead
            titleId={titleId}
            titleRef={titleRef}
            title="사람 목록"
            count={`${found!.length}명`}
            actions={<IconButton tone="neutral" icon={RotateCw} label="사람 목록 다시 읽기" />}
          >
            <SearchField label="이름으로 찾기" placeholder="이름" search={search} />
          </ListHead>
          <Paged items={found!} size={20} resetKey={search.value} moreLabel={(count) => `${count}명 더 보기`}>
            {(shown) => (
              <ul className="max-sm:grid max-sm:gap-gym-8">
                {shown.map((it) => (
                  <ListRow key={it.id} current={it.id === id} className="flex items-center gap-gym-12">
                    <div className="min-w-0 flex-1">
                      <RowLink to={`${base}/${it.id}`} current={it.id === id} className="block text-gym-body-16 font-bold">
                        {it.name}
                      </RowLink>
                      <p className="text-gym-small-13 text-gym-muted">{phoneLabel(it.phone)}</p>
                    </div>
                    <Chip tone="line">미노출</Chip>
                  </ListRow>
                ))}
              </ul>
            )}
          </Paged>
        </>
      }
      detail={
        person ? (
          <PersonDetail key={person.id} name={person.name} back={base} hideTabs={Number(person.id.slice(1)) >= HIDES_TABS} />
        ) : (
          <StateBlock kind="empty" icon={UserRound} title="사람을 골라 주세요" />
        )
      }
    />
  )
}

function PersonDetail({ name, back, hideTabs }: { name: string; back: string; hideTabs: boolean }) {
  const titleRef = useScreenTitle()
  const [open, setOpen] = useState<number>()
  // 권한이 없을 때처럼 한쪽 상세에서는 보내지 않는다.
  const { data } = useCenterQuery(
    'classTypes',
    [name],
    (options, centerId) => listClassTypes({ ...options, path: { centerId } }),
    { enabled: !hideTabs },
  )
  return (
    <>
      <DetailBack to={back} label="사람 목록으로" hideTabs={hideTabs} />
      <header className="flex items-start justify-between gap-gym-12">
        <h2 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold sm:text-gym-title-26">
          {name}
        </h2>
        <IconButton tone="surface" icon={RotateCw} label="사람 상세 다시 읽기" />
      </header>
      <Panel title="수강권">
        <Chip tone="plain">만료</Chip>
        <output>{data ? '읽음' : '읽지 않음'}</output>
      </Panel>
      <Panel title="명단" rows count={<strong>30명</strong>} aria-label="명단">
        <ul className="max-sm:grid max-sm:gap-gym-8">
          {Array.from({ length: 30 }, (_, index) => (
            <li key={index} className="rounded-gym-16 bg-gym-surface px-gym-16 max-sm:py-gym-8">
              <span className="max-sm:hidden">이가상 {index}</span>
              <ExpandButton
                name={`이가상 ${index}`}
                open={open === index}
                onToggle={() => setOpen(open === index ? undefined : index)}
              />
            </li>
          ))}
        </ul>
      </Panel>
    </>
  )
}
