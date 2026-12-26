import { FullPane } from '@/ui/FullPane'
import { ScreenTitle } from '@/ui/ScreenTitle'
import { useScreenTitle } from '@/ui/use-screen-title'
import { AllMenu } from './AllMenu'
import { useMenu } from './use-menu'

/** 휴대폰의 전체 탭. 탭에 없는 나머지 메뉴를 모은다. */
export function AllMenuPage() {
  const titleRef = useScreenTitle()
  const { menu } = useMenu()
  return (
    <FullPane>
      <ScreenTitle ref={titleRef}>전체</ScreenTitle>
      <AllMenu groups={menu.rest} />
    </FullPane>
  )
}
