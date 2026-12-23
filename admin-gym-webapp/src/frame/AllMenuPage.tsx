import { FullPane } from '@/ui/FullPane'
import { useScreenTitle } from '@/ui/use-screen-title'
import { AllMenu } from './AllMenu'
import { useMenu } from './use-menu'

/** 휴대폰의 전체 탭. 탭에 없는 나머지 메뉴를 모은다. */
export function AllMenuPage() {
  const titleRef = useScreenTitle()
  const { menu } = useMenu()
  return (
    <FullPane>
      <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
        전체
      </h1>
      <AllMenu groups={menu.rest} />
    </FullPane>
  )
}
