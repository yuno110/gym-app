import { genderLabel } from '@/lib/gender'
import { periodLabel } from '@/lib/datetime'
import { passMark } from '@/lib/pass-status'
import { phoneLabel } from '@/lib/phone'
import { FactGrid } from '@/ui/FactGrid'
import { StateBlock } from '@/ui/StateBlock'
import { useCandidateMember } from './requests-queries'

/** 펼친 예전 기록의 정보. 탈퇴한 때의 것이다. 펼쳐도 고른 것이 되지 않는다. */
export function CandidateDetail({ joinRequestId, centerMemberId }: { joinRequestId: string; centerMemberId: string }) {
  const { data: old, isError, isFetching, refetch } = useCandidateMember(joinRequestId, centerMemberId)
  if (isFetching) return <StateBlock kind="loading" title="예전 정보를 불러오고 있어요" inPanel />
  if (isError || !old) {
    return (
      <StateBlock
        kind="error"
        title="예전 정보를 불러오지 못했어요"
        onRetry={() => void refetch({ cancelRefetch: false })}
        inPanel
      />
    )
  }
  return (
    <>
      <FactGrid
        facts={[
          { name: '이름', lines: [old.name] },
          { name: '휴대폰 번호', lines: [phoneLabel(old.phone)] },
          { name: '생년월일', lines: [old.birthDate] },
          { name: '성별', lines: [genderLabel(old.gender)] },
        ]}
      />
      {/* 수강권 조회 권한이 없으면 passes가 없다. */}
      {old.passes && (
        <>
          <p className="mt-gym-16 text-gym-label-14 font-bold">수강권</p>
          {old.passes.length === 0 ? (
            <p className="text-gym-small-13 text-gym-muted">등록된 수강권이 없어요.</p>
          ) : (
            <ul className="text-gym-small-13 text-gym-muted">
              {old.passes.map((pass) => {
                const mark = passMark(pass, old.today)
                return (
                  <li key={pass.passId}>
                    {pass.name} · <span className="whitespace-nowrap">{periodLabel(pass.startsOn, pass.endsOn)}</span>
                    {mark && ` · ${mark}`}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </>
  )
}
