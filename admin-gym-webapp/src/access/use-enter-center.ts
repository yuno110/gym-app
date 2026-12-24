import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import { askToLeave } from '@/forms/leave-state'
import { chooseCenter, type ChosenCenter } from './center-selection'

/**
 * 센터를 고르고 그 센터의 수업 일정으로 간다. 센터 목록과 상단 바의 전환이 함께 쓴다.
 * 적던 내용이나 처리 중인 일이 있으면 센터를 고르기 전에 먼저 묻는다.
 */
export function useEnterCenter() {
  const navigate = useNavigate()
  return useCallback(
    (center: ChosenCenter) =>
      askToLeave(() => {
        chooseCenter(center)
        // 고른 센터와 주소를 한 번에 그린다. 따로 그리면 둘이 다른 사이 "볼 수 없는 화면"이 스친다.
        void navigate(`/centers/${center.centerId}/classes`, { flushSync: true })
      }),
    [navigate],
  )
}
